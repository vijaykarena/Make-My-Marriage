import mongoose, { type ClientSession } from "mongoose";
import { connect } from "@/lib/db";
import {
  Guest,
  GuestInvitation,
  GuestReceipt,
  GuestBatchReceipt,
  type GuestRecord,
  type GuestInvitationRecord,
} from "@/models/guest";
import { Wedding } from "@/models/wedding";
import { WeddingEvent } from "@/models/event";
import { lockMember, lockWedding, type Actor } from "../wedding/guards";
import { WeddingError } from "../wedding/service";
import { hash, issueToken, link } from "./links";
import type { Submission } from "./schema";

export async function getInvitation(
  weddingId: string,
  id: string,
  session?: ClientSession,
) {
  const invitation = await GuestInvitation.findOne({
    weddingId,
    _id: id,
  }).session(session ?? null);
  if (!invitation) throw new WeddingError(404, "NOT_FOUND");
  const guest = await Guest.findOne({
    weddingId,
    _id: invitation.guestId,
    invitationId: id,
  }).session(session ?? null);
  if (!guest) throw new WeddingError(404, "NOT_FOUND");
  return { invitation, guest };
}
type RecordPair = Awaited<ReturnType<typeof getInvitation>>;
type Invitation = RecordPair["invitation"];
type WeddingRow = NonNullable<Awaited<ReturnType<typeof lockWedding>>>;
type WithId<T> = T & { _id: mongoose.Types.ObjectId };
export function memberView({
  invitation: i,
  guest,
}: {
  invitation: WithId<GuestInvitationRecord>;
  guest: WithId<GuestRecord>;
}) {
  return {
    id: String(i._id),
    guestId: String(guest._id),
    guestName: guest.name,
    invitedCountSnapshot: i.invitedCountSnapshot,
    invitedEventIds: i.invitedEventIds.map(String),
    invitationRevision: i.invitationRevision,
    rsvpState: i.rsvpState,
    emailState: i.emailState,
    email: guest.email,
    tokenVersion: i.tokenVersion ?? 0,
    revokedAt: i.revokedAt?.toISOString() ?? null,
    rsvpDeadlineAt: i.rsvpDeadlineAt?.toISOString(),
    submittedAt: i.submittedAt?.toISOString() ?? null,
    lastEmailAt: i.lastEmailAt?.toISOString(),
    lastCorrectedAt: i.lastCorrectedAt?.toISOString(),
    lastCorrectedBy: i.lastCorrectedBy?.toString(),
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
    responses: i.responses.map((row) => ({
      eventId: String(row.eventId),
      decision: row.decision,
      attendeeCount: row.attendeeCount,
      source: row.source,
      recordedAt: row.recordedAt.toISOString(),
      recordedBy: row.recordedBy?.toString(),
      correctionReason: row.correctionReason,
      inactiveAt: row.inactiveAt?.toISOString(),
    })),
  };
}
export type InvitationView = ReturnType<typeof memberView>;
export async function guestView(
  pair: RecordPair,
  wedding: WeddingRow,
  session?: ClientSession,
) {
  const { invitation: i, guest } = pair;
  const events = await WeddingEvent.find({
    weddingId: i.weddingId,
    _id: { $in: i.invitedEventIds },
    cancelledAt: null,
  })
    .sort({ startAt: 1 })
    .session(session ?? null);
  return {
    guestName: guest.name,
    invitedCount: i.invitedCountSnapshot,
    brideName: wedding.bride.name,
    groomName: wedding.groom.name,
    primaryDate: wedding.primaryDate,
    timezone: wedding.timezone,
    expiresAt: wedding.expiresAt.toISOString(),
    invitationRevision: i.invitationRevision,
    rsvpState: i.rsvpState,
    rsvpDeadlineAt: i.rsvpDeadlineAt?.toISOString(),
    canSubmit:
      !i.revokedAt &&
      i.rsvpState === "PENDING" &&
      events.length > 0 &&
      (!i.rsvpDeadlineAt || i.rsvpDeadlineAt.getTime() > Date.now()),
    events: events.map((e) => ({
      id: String(e._id),
      type: e.type,
      name: e.name,
      localDate: e.localDate,
      startAt: e.startAt.toISOString(),
      endAt: e.endAt?.toISOString(),
      timezone: e.timezone,
      venueName: e.venueName,
      address: e.address,
      mapsUrl: e.mapsUrl,
      dressCode: e.dressCode,
      description: e.description,
    })),
    answers: i.responses
      .filter(
        (row) =>
          !row.inactiveAt && events.some((e) => e._id.equals(row.eventId)),
      )
      .map((row) => ({
        eventId: String(row.eventId),
        decision: row.decision,
        attendeeCount: row.attendeeCount,
      })),
  };
}
export type GuestView = Awaited<ReturnType<typeof guestView>>;
export async function readGuest(tokenHash: string, session?: ClientSession) {
  await connect();
  const invite = await GuestInvitation.findOne({
    tokenHash,
    revokedAt: null,
  }).session(session ?? null);
  if (!invite) throw new WeddingError(410, "INVITATION_UNAVAILABLE");
  const weddingId = String(invite.weddingId);
  const wedding = session
    ? await lockWedding(weddingId, session)
    : await Wedding.findOne({
        _id: weddingId,
        status: "ACTIVE",
        expiresAt: { $gt: new Date() },
      });
  if (!wedding) throw new WeddingError(410, "INVITATION_UNAVAILABLE");
  const pair = await getInvitation(weddingId, String(invite._id), session);
  if (
    pair.invitation.revokedAt ||
    pair.invitation.tokenVersion !== invite.tokenVersion
  )
    throw new WeddingError(410, "INVITATION_UNAVAILABLE");
  return { pair, wedding };
}

function record(i: Invitation, input: Submission, actor?: Actor) {
  const first = i.rsvpState === "PENDING";
  const digest = hash(
    JSON.stringify(
      input.answers.slice().sort((a, b) => a.eventId.localeCompare(b.eventId)),
    ),
  );
  if (!actor && !first) {
    if (i.submissionDigest === digest) return false;
    throw new WeddingError(409, "RSVP_ALREADY_SUBMITTED");
  }
  if (i.invitationRevision !== input.expectedInvitationRevision)
    throw new WeddingError(409, "INVITATION_CHANGED");
  if (!actor && i.rsvpDeadlineAt && i.rsvpDeadlineAt.getTime() <= Date.now())
    throw new WeddingError(422, "DEADLINE_PASSED");
  if (
    actor &&
    first &&
    !("confirmFinalSubmission" in input && input.confirmFinalSubmission)
  )
    throw new WeddingError(422, "CONFIRM_REQUIRED");
  const ids = i.invitedEventIds.map(String);
  if (
    (first && input.answers.length !== ids.length) ||
    input.answers.some(
      (a) =>
        !ids.includes(a.eventId) || a.attendeeCount > i.invitedCountSnapshot,
    )
  )
    throw new WeddingError(422, "INVALID_ANSWERS");
  const now = new Date();
  for (const answer of input.answers) {
    const previous = i.responses.find((row) =>
      row.eventId.equals(answer.eventId),
    );
    const details = {
      ...answer,
      recordedAt: now,
      source: actor ? "MEMBER" : "GUEST",
      recordedBy: actor?.id,
      correctionReason: "reason" in input ? input.reason : undefined,
      inactiveAt: undefined,
    };
    if (previous) previous.set(details);
    else i.responses.push(details);
  }
  if (first)
    i.set({
      rsvpState: "SUBMITTED",
      submittedAt: now,
      submissionDigest: digest,
    });
  if (actor) i.set({ lastCorrectedAt: now, lastCorrectedBy: actor.id });
  if (i.responses.length > 100) throw new WeddingError(422, "ANSWER_LIMIT");
  i.invitationRevision++;
  return true;
}
export async function submitGuest(tokenHash: string, input: Submission) {
  await connect();
  return mongoose.connection.transaction(async (session) => {
    const { pair, wedding } = await readGuest(tokenHash, session);
    const i = pair.invitation;
    const current = await GuestInvitation.findById(i._id)
      .select("+submissionDigest")
      .session(session);
    if (!current) throw new WeddingError(410, "INVITATION_UNAVAILABLE");
    if (record(current, input)) await current.save({ session });
    return guestView({ ...pair, invitation: current }, wedding, session);
  });
}
type Action =
  | "copy-link"
  | "rotate"
  | "revoke"
  | "restore"
  | "send"
  | "resend"
  | "remind"
  | "correct-rsvp"
  | "deadline";
type Body =
  | Submission
  | { expectedInvitationRevision: number; rsvpDeadlineAt: string | null }
  | { confirm: true }
  | null;
export async function bindBulkSend(
  actor: Actor,
  weddingId: string,
  key: string,
  request: { ids: string[]; mode: "SEND" | "REMIND" },
) {
  const scope = hash(JSON.stringify([actor.id, weddingId, "bulk-send", key]));
  const digest = hash(JSON.stringify(request));
  await GuestBatchReceipt.init();
  // Reserve the key before any recipient can be queued, including concurrent retries.
  const receipt = await GuestBatchReceipt.findOneAndUpdate(
    { _id: scope },
    {
      $setOnInsert: {
        weddingId,
        digest,
        expiresAt: new Date(Date.now() + 86400000),
      },
    },
    { upsert: true, returnDocument: "after" },
  );
  if (receipt.digest !== digest)
    throw new WeddingError(409, "IDEMPOTENCY_CONFLICT");
  return scope;
}

export async function manage(
  actor: Actor,
  weddingId: string,
  id: string,
  action: Action,
  body: Body,
  key: string,
) {
  await connect();
  await Promise.all([GuestInvitation.init(), GuestReceipt.init()]);
  const scope = key
    ? hash(JSON.stringify([actor.id, weddingId, id, action, key]))
    : null;
  const digest = hash(JSON.stringify(body));
  return mongoose.connection.transaction(async (session) => {
    const { wedding } = await lockMember(actor, weddingId, session);
    const pair = await getInvitation(weddingId, id, session);
    const { invitation: i, guest } = pair;
    const prior = scope
      ? await GuestReceipt.findById(scope).session(session)
      : null;
    if (prior && prior.digest !== digest)
      throw new WeddingError(409, "IDEMPOTENCY_CONFLICT");
    const email =
      action === "send" || action === "resend" || action === "remind";
    const share =
      action === "copy-link" || action === "rotate" || action === "restore";
    if (prior && share && prior.tokenVersion !== i.tokenVersion)
      throw new WeddingError(409, "INVITATION_CHANGED");
    if (!prior) {
      if (action === "deadline" && body && "rsvpDeadlineAt" in body) {
        if (body.expectedInvitationRevision !== i.invitationRevision)
          throw new WeddingError(409, "STALE_REVISION");
        const due = body.rsvpDeadlineAt ? new Date(body.rsvpDeadlineAt) : null;
        if (due && due > wedding.expiresAt)
          throw new WeddingError(422, "DEADLINE_AFTER_EXPIRY");
        i.rsvpDeadlineAt = due;
        i.invitationRevision++;
      } else if (action === "correct-rsvp" && body && "answers" in body) {
        record(i, body, actor);
      } else if (action === "revoke") {
        if (!i.revokedAt)
          i.set({
            revokedAt: new Date(),
            tokenHash: undefined,
            tokenCiphertext: undefined,
            tokenVersion: i.tokenVersion + 1,
            emailState: "SUPPRESSED",
            emailVersion: i.emailVersion + 1,
          });
      } else {
        if (action === "restore" && !i.revokedAt)
          throw new WeddingError(409, "NOT_REVOKED");
        if (action !== "restore" && i.revokedAt)
          throw new WeddingError(410, "INVITATION_REVOKED");
        if (!i.invitedEventIds.length) throw new WeddingError(422, "NO_EVENTS");
        if (action === "remind" && i.rsvpState === "SUBMITTED")
          throw new WeddingError(409, "RSVP_ALREADY_SUBMITTED");
        if (
          action === "remind" &&
          i.rsvpDeadlineAt &&
          i.rsvpDeadlineAt.getTime() <= Date.now()
        )
          throw new WeddingError(422, "DEADLINE_PASSED");
        if (email && !guest.email)
          throw new WeddingError(422, "EMAIL_REQUIRED");
        if (email && ["QUEUED", "SENDING"].includes(i.emailState))
          throw new WeddingError(409, "EMAIL_PENDING");
        if (action === "restore" || action === "rotate" || !i.tokenVersion)
          i.set({
            ...issueToken(id),
            revokedAt: null,
            tokenVersion: i.tokenVersion + 1,
            emailState: "NOT_SENT",
            emailVersion: i.emailVersion + 1,
          });
        if (email)
          i.set({
            emailState: "QUEUED",
            emailVersion: i.emailVersion + 1,
            issuedBy: actor.id,
          });
      }
      await i.save({ session });
      if (scope)
        await GuestReceipt.create(
          [
            {
              _id: scope,
              weddingId,
              guestId: guest._id,
              digest,
              tokenVersion: i.tokenVersion,
              emailVersion: i.emailVersion,
              expiresAt: new Date(Date.now() + 86400000),
            },
          ],
          { session },
        );
    }
    if (share) {
      const secret = await GuestInvitation.findOne({
        _id: id,
        weddingId,
        revokedAt: null,
      })
        .select("+tokenCiphertext")
        .session(session);
      if (!secret?.tokenCiphertext)
        throw new WeddingError(410, "INVITATION_REVOKED");
      return {
        invitation: memberView(pair),
        link: link(id, secret.tokenCiphertext),
        tokenVersion: i.tokenVersion,
      };
    }
    if (email)
      return {
        resourceId: id,
        state: "QUEUED",
        emailState: "QUEUED",
        version: prior?.emailVersion ?? i.emailVersion,
      };
    return memberView(pair);
  });
}
