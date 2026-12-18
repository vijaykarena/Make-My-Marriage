import { createHash, randomBytes } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { connect } from "@/lib/db";
import { Membership } from "@/models/membership";
import { Wedding } from "@/models/wedding";
import {
  WorkspaceInvitation,
  InvitationReceipt,
  type InvitationRecord,
} from "@/models/workspace-invitation";
import { User, limited } from "@/modules/auth/db";
import { findWorkspace, publicWedding, WeddingError } from "../service";
import { invitationToken, revokeInput } from "./schema";

type Actor = { id: string; version: number };
const week = 7 * 24 * 60 * 60 * 1000;
const open = { purpose: "PARTNER", consumedAt: null, revokedAt: null } as const;

function hash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function matchingToken(tokenHash: string) {
  return {
    $or: [
      { tokenHash },
      { "pendingEmailTokens.hash": tokenHash },
      { pendingTokenHashes: tokenHash },
    ],
  };
}

function invitationState(invite: InvitationRecord) {
  if (invite.consumedAt) return "ACCEPTED";
  if (invite.revokedAt) return "REVOKED";
  if (invite.expiresAt.getTime() <= Date.now()) return "EXPIRED";
  return "PENDING";
}

export function summary(
  invite: InvitationRecord & { _id: mongoose.Types.ObjectId },
) {
  const { purpose, targetEmail, expiresAt, emailState, createdAt, updatedAt } =
    invite;
  return {
    id: String(invite._id),
    purpose,
    targetEmail,
    expiresAt,
    emailState,
    linkVersion: invite.activeLinkVersion ?? invite.tokenVersion,
    state: invitationState(invite),
    createdAt,
    updatedAt,
  };
}

function sessionFilter(actor: Actor) {
  return {
    _id: actor.id,
    status: "ACTIVE",
    verifiedAt: { $ne: null },
    sessionVersion: actor.version,
  } as const;
}

async function verifiedUser(actor: Actor, session: ClientSession) {
  const user = await User.findOneAndUpdate(
    sessionFilter(actor),
    { $inc: { writeFence: 1 } },
    { session, timestamps: false },
  );
  if (!user) throw new WeddingError(401, "UNAUTHENTICATED");
  return user;
}

// Every partner mutation writes the same wedding, so competing requests
// recheck their conditions after the winning transaction commits.
async function lockWedding(weddingId: string, session: ClientSession) {
  const wedding = await Wedding.findOneAndUpdate(
    { _id: weddingId, status: "ACTIVE", expiresAt: { $gt: new Date() } },
    { $inc: { writeFence: 1 } },
    { session, timestamps: false },
  );
  if (!wedding) throw new WeddingError(410, "WORKSPACE_UNAVAILABLE");
  return wedding;
}

async function adminWrite<T>(
  actor: Actor,
  weddingId: string,
  run: (session: ClientSession, email: string, expiresAt: Date) => Promise<T>,
) {
  await connect();
  await Promise.all([WorkspaceInvitation.init(), InvitationReceipt.init()]);
  return mongoose.connection.transaction(async (session) => {
    const user = await verifiedUser(actor, session);
    const member = await Membership.findOne({
      weddingId,
      userId: user._id,
    }).session(session);
    if (!member) throw new WeddingError(404, "NOT_FOUND");
    if (member.role !== "ADMIN") throw new WeddingError(403, "FORBIDDEN");
    const wedding = await lockWedding(weddingId, session);
    return run(session, user.emailNormalized, wedding.expiresAt);
  });
}

export async function requireMember(actor: Actor, weddingId: string) {
  await connect();
  if (!(await User.exists(sessionFilter(actor))))
    throw new WeddingError(401, "UNAUTHENTICATED");
  const workspace = await findWorkspace(actor.id, weddingId);
  if (!workspace) throw new WeddingError(404, "NOT_FOUND");
  return workspace.role;
}

export async function latestPartnerInvitation(actor: Actor, weddingId: string) {
  if ((await requireMember(actor, weddingId)) !== "ADMIN")
    throw new WeddingError(403, "FORBIDDEN");
  const invite = await WorkspaceInvitation.findOne({
    weddingId,
    purpose: "PARTNER",
  }).sort({ createdAt: -1, _id: -1 });
  return invite ? summary(invite) : null;
}

type Issue =
  | { action: "create"; targetEmail: string; sendEmail: boolean }
  | { action: "resend"; id: string; sendEmail: boolean }
  | { action: "copy"; id: string; sendEmail: false };

// The wedding lock serializes receipt lookup and issuance in one transaction.
export async function issuePartnerLink(
  actor: Actor,
  weddingId: string,
  request: Issue,
  key: string,
) {
  const scope = hash(
    JSON.stringify([
      actor.id,
      weddingId,
      request.action,
      "id" in request ? request.id : null,
      key,
    ]),
  );
  const digest = hash(JSON.stringify(request));
  return adminWrite(actor, weddingId, async (session, email, weddingExpiry) => {
    const previous = await InvitationReceipt.findById(scope).session(session);
    if (previous) {
      if (previous.digest !== digest)
        throw new WeddingError(409, "IDEMPOTENCY_CONFLICT");
      const invite = await pendingInvitation(
        weddingId,
        String(previous.invitationId),
        session,
      );
      return {
        invitation: summary(invite),
        version: invite.tokenVersion,
        token: null,
      };
    }

    const token = randomBytes(32).toString("base64url");
    let invite;
    if (request.action === "create") {
      const { targetEmail } = request;
      if (targetEmail === email) throw new WeddingError(422, "SELF_INVITATION");
      const full = await Membership.exists({
        weddingId,
        role: "ADMIN",
        adminSlot: 2,
      }).session(session);
      if (full) throw new WeddingError(409, "ADMIN_SLOTS_FULL");
      const pending = await WorkspaceInvitation.exists({
        weddingId,
        ...open,
        expiresAt: { $gt: new Date() },
      }).session(session);
      if (pending) throw new WeddingError(409, "PARTNER_INVITE_PENDING");

      invite = new WorkspaceInvitation({
        weddingId,
        purpose: "PARTNER",
        issuedBy: actor.id,
        targetEmail,
        tokenHash: hash(token),
        expiresAt: new Date(
          Math.min(Date.now() + week, weddingExpiry.getTime()),
        ),
      });
    } else {
      invite = await pendingInvitation(weddingId, request.id, session);
      invite.activeLinkVersion ??= invite.tokenVersion;
      invite.tokenVersion++;
      if (!request.sendEmail) {
        invite.tokenHash = hash(token);
        invite.activeLinkVersion = invite.tokenVersion;
        invite.pendingTokenHashes = undefined;
        invite.markModified("pendingTokenHashes");
        invite.pendingEmailTokens = undefined;
        invite.markModified("pendingEmailTokens");
      }
    }
    // Replays and aborted transactions don't consume a recipient's allowance.
    if (
      request.sendEmail &&
      (await limited("partner-email", invite.targetEmail, 5, session))
    )
      throw new WeddingError(429, "RATE_LIMITED");
    invite.emailState = request.sendEmail ? "QUEUED" : "NOT_SENT";
    await invite.save({ session });
    await new InvitationReceipt({
      _id: scope,
      digest,
      invitationId: invite._id,
      expiresAt: new Date(Date.now() + 86400000),
    }).save({ session });
    return { invitation: summary(invite), version: invite.tokenVersion, token };
  });
}

async function pendingInvitation(
  weddingId: string,
  id: string,
  session: ClientSession,
) {
  const invite = await WorkspaceInvitation.findOne({
    _id: id,
    weddingId,
    ...open,
    expiresAt: { $gt: new Date() },
  }).session(session);
  if (!invite) throw new WeddingError(409, "INVITE_NOT_PENDING");
  return invite;
}

export async function revokePartnerInvitation(
  actor: Actor,
  weddingId: string,
  id: string,
  input: unknown,
) {
  if (!revokeInput.safeParse(input).success)
    throw new WeddingError(422, "INVALID_INPUT");
  return adminWrite(actor, weddingId, async (session) => {
    const invite = await pendingInvitation(weddingId, id, session);
    invite.revokedAt = new Date();
    if (invite.emailState === "QUEUED" || invite.emailState === "SENDING")
      invite.emailState = "SUPPRESSED";
    await invite.save({ session });
  });
}

type DeliveryAttempt = {
  weddingId: string;
  id: string;
  version: number;
  token: string;
};

function sendingInvitation({ weddingId, id, version }: DeliveryAttempt) {
  return {
    _id: id,
    weddingId,
    ...open,
    expiresAt: { $gt: new Date() },
    tokenVersion: version,
    emailState: "SENDING" as const,
  };
}

export async function stageEmailToken(attempt: DeliveryAttempt) {
  const result = await WorkspaceInvitation.updateOne(
    sendingInvitation(attempt),
    {
      $addToSet: {
        pendingEmailTokens: {
          hash: hash(attempt.token),
          version: attempt.version,
        },
      },
    },
    // An unknown schema path must never turn staging into a timestamp-only write.
    { strict: "throw" },
  );
  return result.matchedCount === 1;
}

export async function finishResend(
  attempt: DeliveryAttempt,
  emailState: "ACCEPTED" | "FAILED" | "UNKNOWN",
) {
  await connect();
  const { id, weddingId, version, token } = attempt;
  const tokenHash = hash(token);
  return mongoose.connection.transaction(async (session) => {
    await lockWedding(weddingId, session);
    const filter = {
      _id: id,
      weddingId,
      ...open,
      expiresAt: { $gt: new Date() },
      pendingEmailTokens: { $elemMatch: { hash: tokenHash, version } },
    };
    const invite = await WorkspaceInvitation.findOne(filter).session(session);
    if (!invite) return false;
    const latest = invite.tokenVersion === version;
    if (!latest && emailState === "UNKNOWN") return false;
    const result = await WorkspaceInvitation.updateOne(
      filter,
      {
        $set: {
          ...(latest && { emailState }),
          ...(emailState === "ACCEPTED" && {
            tokenHash,
            activeLinkVersion: version,
          }),
        },
        // A confirmed replacement retires older links. Newer attempts still
        // need their own outcome and must remain usable in the meantime.
        ...(emailState === "ACCEPTED" && {
          $unset: { pendingTokenHashes: 1 },
          $pull: { pendingEmailTokens: { version: { $lte: version } } },
        }),
        ...(emailState === "FAILED" && {
          $pull: { pendingEmailTokens: { hash: tokenHash } },
        }),
      },
      { session },
    );
    return result.modifiedCount === 1;
  });
}

export async function previewPartnerInvitation(token: string) {
  if (!invitationToken.safeParse(token).success)
    throw new WeddingError(404, "NOT_FOUND");
  const { preview } = await findInvitationForPreview(hash(token));
  return preview;
}

// Bind acceptance to the preview the user saw without exposing the token hash.
export function previewReference(tokenHash: string) {
  return hash("accept:" + tokenHash);
}

export async function acceptPartnerInvitation(actor: Actor, tokenHash: string) {
  await connect();
  await Promise.all([Membership.init(), WorkspaceInvitation.init()]);
  return mongoose.connection.transaction(async (session) => {
    const user = await verifiedUser(actor, session);
    const invite = await WorkspaceInvitation.findOne({
      purpose: "PARTNER",
      ...matchingToken(tokenHash),
      revokedAt: null,
    }).session(session);
    if (!invite) throw new WeddingError(404, "NOT_FOUND");
    if (invite.targetEmail !== user.emailNormalized)
      throw new WeddingError(403, "EMAIL_MISMATCH");
    if (invite.expiresAt.getTime() <= Date.now())
      throw new WeddingError(410, "LINK_EXPIRED");
    const weddingId = String(invite.weddingId);
    const wedding = await lockWedding(weddingId, session);
    const existing = await Membership.findOne({ userId: user._id }).session(
      session,
    );
    if (invite.consumedAt) {
      // A duplicate submission from the successful recipient can safely get
      // the same result while their membership and wedding are still active.
      if (
        String(invite.consumedBy) === actor.id &&
        String(existing?.weddingId) === weddingId &&
        existing?.role === "ADMIN"
      )
        return publicWedding({ wedding: wedding.toObject(), role: "ADMIN" });
      throw new WeddingError(410, "LINK_EXPIRED");
    }
    const issuer = await Membership.exists({
      weddingId,
      userId: invite.issuedBy,
      role: "ADMIN",
    }).session(session);
    if (!issuer) throw new WeddingError(410, "LINK_EXPIRED");
    if (existing) throw new WeddingError(409, "ACTIVE_MEMBERSHIP_EXISTS");
    const slots = await Membership.find({ weddingId, role: "ADMIN" })
      .select("adminSlot")
      .session(session);
    if (slots.length >= 2) throw new WeddingError(409, "ADMIN_SLOTS_FULL");
    const adminSlot = slots.some((member) => member.adminSlot === 1) ? 2 : 1;
    await new Membership({
      weddingId,
      userId: user._id,
      role: "ADMIN",
      adminSlot,
    }).save({ session });
    invite.consumedAt = new Date();
    invite.consumedBy = user._id;
    // Retain the winning token for an idempotent retry by the recipient.
    invite.tokenHash = tokenHash;
    invite.pendingTokenHashes = undefined;
    invite.markModified("pendingTokenHashes");
    invite.pendingEmailTokens = undefined;
    invite.markModified("pendingEmailTokens");
    if (invite.emailState === "QUEUED" || invite.emailState === "SENDING")
      invite.emailState = "SUPPRESSED";
    await invite.save({ session });
    return publicWedding({ wedding: wedding.toObject(), role: "ADMIN" });
  });
}

export async function findInvitationForPreview(tokenHash: string) {
  await connect();
  const invite = await WorkspaceInvitation.findOne({
    ...open,
    ...matchingToken(tokenHash),
  });
  if (!invite) throw new WeddingError(404, "NOT_FOUND");
  const wedding = await Wedding.findById(invite.weddingId).select(
    "title status expiresAt",
  );
  if (
    !wedding ||
    wedding.status !== "ACTIVE" ||
    wedding.expiresAt.getTime() <= Date.now() ||
    invite.expiresAt.getTime() <= Date.now()
  )
    throw new WeddingError(410, "LINK_EXPIRED");
  return {
    targetEmail: invite.targetEmail,
    preview: {
      purpose: invite.purpose,
      weddingTitle: wedding.title,
      expiresAt: invite.expiresAt,
      requiresMatchingEmail: true,
    },
  };
}
