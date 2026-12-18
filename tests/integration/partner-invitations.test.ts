import { createHash, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect } from "@/lib/db";
import { Membership } from "@/models/membership";
import { Wedding } from "@/models/wedding";
import { WorkspaceInvitation } from "@/models/workspace-invitation";
import { User } from "@/modules/auth/db";
import { createWedding } from "@/modules/wedding/service";
import {
  acceptPartnerInvitation,
  issuePartnerLink,
  finishResend,
  latestPartnerInvitation,
  previewPartnerInvitation,
  revokePartnerInvitation,
  stageEmailToken,
} from "@/modules/wedding/partner-invitations/service";
import { parseAction } from "@/modules/wedding/partner-invitations/handlers";

type Actor = { id: string; version: number };
async function issueLink(
  actor: Actor,
  weddingId: string,
  action: "create" | "copy" | "resend",
  id: string,
  body: unknown,
) {
  const request = parseAction(action, id, body);
  const result = await issuePartnerLink(
    actor,
    weddingId,
    request,
    randomUUID(),
  );
  if (!result.token) throw Error("Unexpected replay");
  return {
    ...result,
    token: result.token,
    weddingId,
    id: result.invitation.id,
  };
}
function createPartnerInvitation(
  actor: Actor,
  weddingId: string,
  input: typeof target,
) {
  return issueLink(actor, weddingId, "create", "", {
    ...input,
    sendEmail: false,
  });
}
async function prepareResend(actor: Actor, weddingId: string, id: string) {
  const attempt = await issueLink(actor, weddingId, "resend", id, {});
  await WorkspaceInvitation.updateOne(
    { _id: id, tokenVersion: attempt.version, emailState: "QUEUED" },
    { emailState: "SENDING" },
  );
  expect(await stageEmailToken(attempt)).toBe(true);
  return attempt;
}
function copyPartnerLink(
  actor: Actor,
  weddingId: string,
  id: string,
  body: unknown,
) {
  return issueLink(actor, weddingId, "copy", id, body);
}

const { INVITATION_TEST_DB, MONGODB_DB_NAME, MONGODB_URI } = process.env;
const target = { targetEmail: "  Priya@Example.test " };
const day = 86400000;

describe.skipIf(!INVITATION_TEST_DB)(
  "partner invitations on an isolated replica set",
  () => {
    let actor: { id: string; version: number };
    let weddingId: string;
    beforeAll(async () => {
      if (
        !/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=test\w+$/.test(
          MONGODB_URI ?? "",
        ) ||
        !/^wedding_test_[a-f0-9]{32}$/.test(INVITATION_TEST_DB ?? "") ||
        MONGODB_DB_NAME !== INVITATION_TEST_DB
      )
        throw Error("Use npm run test:invitations");
      await connect();
      const user = await User.findOne({
        emailNormalized: "riya@example.test",
      }).orFail();
      actor = { id: String(user._id), version: user.sessionVersion };
      const wedding = await createWedding(
        actor,
        {
          title: "Our wedding",
          partner: "bride",
          bride: { name: "Riya" },
          groom: { name: "Aarav" },
          city: "Surat",
          primaryDate: "2099-02-12",
        },
        randomUUID(),
      );
      weddingId = wedding.id;
    }, 20000);
    afterAll(async () => {
      await mongoose.disconnect();
    });

    async function issue() {
      const issued = await createPartnerInvitation(actor, weddingId, target);
      return { ...issued, id: issued.invitation.id };
    }

    it("normalizes email, stores a digest and previews only public fields", async () => {
      const start = Date.now();
      const { invitation, token, id } = await issue();
      expect(invitation.targetEmail).toBe("priya@example.test");
      expect(invitation.expiresAt.getTime()).toBeGreaterThanOrEqual(
        start + 7 * day,
      );
      expect(invitation.expiresAt.getTime()).toBeLessThanOrEqual(
        Date.now() + 7 * day,
      );
      const raw = await WorkspaceInvitation.findById(id)
        .select("+tokenHash")
        .lean()
        .orFail();
      expect(raw.tokenHash).toMatch(/^[a-f0-9]{64}$/);
      expect(JSON.stringify(raw)).not.toContain(token);
      expect(await previewPartnerInvitation(token)).toEqual({
        purpose: "PARTNER",
        weddingTitle: "Our wedding",
        expiresAt: invitation.expiresAt,
        requiresMatchingEmail: true,
      });
      await revokePartnerInvitation(actor, weddingId, id, { confirm: true });
      await expect(previewPartnerInvitation(token)).rejects.toThrow(
        "NOT_FOUND",
      );
    });

    it("only returns the invitee email to a current verified administrator", async () => {
      const { id } = await issue();
      const user = await User.findById(actor.id).orFail();
      const original = {
        sessionVersion: actor.version,
        status: user.status,
        verifiedAt: user.verifiedAt,
      };
      try {
        await expect(
          latestPartnerInvitation(actor, weddingId),
        ).resolves.toMatchObject({
          id,
          targetEmail: "priya@example.test",
        });
        for (const change of [
          { sessionVersion: actor.version + 1 },
          { status: "SUSPENDED" },
          { verifiedAt: null },
        ]) {
          await User.updateOne({ _id: actor.id }, { ...original, ...change });
          await expect(
            latestPartnerInvitation(actor, weddingId),
          ).rejects.toMatchObject({
            status: 401,
            message: "UNAUTHENTICATED",
          });
        }
      } finally {
        await User.updateOne({ _id: actor.id }, original);
        await revokePartnerInvitation(actor, weddingId, id, { confirm: true });
      }
    });

    it("prevents self invites, stale sessions and access by non-admins", async () => {
      await expect(
        createPartnerInvitation(actor, weddingId, {
          targetEmail: "RIYA@example.test",
        }),
      ).rejects.toThrow("SELF_INVITATION");
      await expect(
        createPartnerInvitation({ ...actor, version: 1 }, weddingId, target),
      ).rejects.toThrow("UNAUTHENTICATED");
      const other = await User.findOne({
        emailNormalized: "maya@example.test",
      }).orFail();
      const manager = { id: String(other._id), version: 0 };
      await expect(
        createPartnerInvitation(manager, weddingId, target),
      ).rejects.toThrow("NOT_FOUND");
      await Membership.create({
        userId: other._id,
        weddingId,
        role: "MANAGER",
      });
      await expect(
        createPartnerInvitation(manager, weddingId, target),
      ).rejects.toThrow("FORBIDDEN");
      await expect(latestPartnerInvitation(manager, weddingId)).rejects.toThrow(
        "FORBIDDEN",
      );
    });

    it("serializes invitation creation and reconciles overlapping delivery results", async () => {
      const results = await Promise.allSettled([issue(), issue()]);
      const created = results.find((r) => r.status === "fulfilled");
      if (!created) throw Error("No successful invitation");
      expect(results.find((r) => r.status === "rejected")?.reason.message).toBe(
        "PARTNER_INVITE_PENDING",
      );
      const { id, token } = created.value;
      const failed = await prepareResend(actor, weddingId, id);
      expect(failed.invitation.linkVersion).toBe(
        created.value.invitation.linkVersion,
      );
      await finishResend(failed, "FAILED");
      await expect(previewPartnerInvitation(failed.token)).rejects.toThrow(
        "NOT_FOUND",
      );
      await expect(previewPartnerInvitation(token)).resolves.toBeDefined();
      const old = await prepareResend(actor, weddingId, id);
      const recent = await prepareResend(actor, weddingId, id);
      await expect(
        previewPartnerInvitation(recent.token),
      ).resolves.toBeDefined();
      expect(await finishResend(recent, "ACCEPTED")).toBe(true);
      expect(await finishResend(old, "ACCEPTED")).toBe(false);
      await expect(previewPartnerInvitation(token)).rejects.toThrow(
        "NOT_FOUND",
      );
      await expect(
        previewPartnerInvitation(recent.token),
      ).resolves.toBeDefined();
      const delayed = await prepareResend(actor, weddingId, id);
      await expect(copyPartnerLink(actor, weddingId, id, {})).rejects.toThrow(
        "INVALID_INPUT",
      );
      const copied = await copyPartnerLink(actor, weddingId, id, {
        confirmRotation: true,
      });
      expect(await finishResend(delayed, "ACCEPTED")).toBe(false);
      await expect(previewPartnerInvitation(delayed.token)).rejects.toThrow(
        "NOT_FOUND",
      );
      await expect(previewPartnerInvitation(recent.token)).rejects.toThrow(
        "NOT_FOUND",
      );
      await expect(
        previewPartnerInvitation(copied.token),
      ).resolves.toBeDefined();
      await revokePartnerInvitation(actor, weddingId, id, { confirm: true });
      await expect(prepareResend(actor, weddingId, id)).rejects.toThrow(
        "INVITE_NOT_PENDING",
      );
    }, 20000);

    it("applies an older confirmed resend and retires each rejected attempt", async () => {
      const { id, token } = await createPartnerInvitation(actor, weddingId, {
        targetEmail: "overlapping-resends@example.test",
      });
      try {
        const superseded = await prepareResend(actor, weddingId, id);
        const confirmed = await prepareResend(actor, weddingId, id);
        const rejected = await prepareResend(actor, weddingId, id);
        expect(await finishResend(superseded, "FAILED")).toBe(true);
        await expect(
          previewPartnerInvitation(superseded.token),
        ).rejects.toThrow("NOT_FOUND");
        expect(await finishResend(confirmed, "ACCEPTED")).toBe(true);
        await expect(previewPartnerInvitation(token)).rejects.toThrow(
          "NOT_FOUND",
        );
        await expect(
          previewPartnerInvitation(rejected.token),
        ).resolves.toBeDefined();
        expect(await finishResend(rejected, "FAILED")).toBe(true);
        expect(await latestPartnerInvitation(actor, weddingId)).toMatchObject({
          linkVersion: confirmed.version,
          emailState: "FAILED",
        });
        await expect(
          previewPartnerInvitation(confirmed.token),
        ).resolves.toBeDefined();
        await expect(previewPartnerInvitation(rejected.token)).rejects.toThrow(
          "NOT_FOUND",
        );
      } finally {
        await revokePartnerInvitation(actor, weddingId, id, { confirm: true });
      }
    });

    it("rejects a third administrator", async () => {
      const second = await User.findOne({
        emailNormalized: "aarav@example.test",
      }).orFail();
      const membership = await Membership.create({
        weddingId,
        userId: second._id,
        role: "ADMIN",
        adminSlot: 2,
      });
      try {
        await expect(issue()).rejects.toThrow("ADMIN_SLOTS_FULL");
      } finally {
        await membership.deleteOne();
      }
    });

    it("accepts an in-flight email link once for the verified recipient", async () => {
      const original = await issue();
      const attempt = await prepareResend(actor, weddingId, original.id);
      const { token, id } = attempt;
      const digest = createHash("sha256").update(token).digest("hex");
      const user = await User.findOne({
        emailNormalized: target.targetEmail.trim().toLowerCase(),
      }).orFail();
      const recipient = { id: String(user._id), version: user.sessionVersion };
      await expect(acceptPartnerInvitation(actor, digest)).rejects.toThrow(
        "EMAIL_MISMATCH",
      );
      await expect(
        acceptPartnerInvitation(
          { ...recipient, version: recipient.version + 1 },
          digest,
        ),
      ).rejects.toThrow("UNAUTHENTICATED");
      const existing = await Membership.create({
        weddingId: new mongoose.Types.ObjectId(),
        userId: user._id,
        role: "MANAGER",
      });
      await expect(acceptPartnerInvitation(recipient, digest)).rejects.toThrow(
        "ACTIVE_MEMBERSHIP_EXISTS",
      );
      await existing.deleteOne();
      expect((await latestPartnerInvitation(actor, weddingId))?.state).toBe(
        "PENDING",
      );
      const results = await Promise.all([
        acceptPartnerInvitation(recipient, digest),
        acceptPartnerInvitation(recipient, digest),
      ]);
      expect(results.map(({ id, myRole }) => ({ id, myRole }))).toEqual([
        { id: weddingId, myRole: "ADMIN" },
        { id: weddingId, myRole: "ADMIN" },
      ]);
      expect(
        await Membership.countDocuments({ weddingId, role: "ADMIN" }),
      ).toBe(2);
      expect((await latestPartnerInvitation(actor, weddingId))?.state).toBe(
        "ACCEPTED",
      );
      await expect(previewPartnerInvitation(token)).rejects.toThrow(
        "NOT_FOUND",
      );
      expect(await finishResend(attempt, "ACCEPTED")).toBe(false);
      const originalDigest = createHash("sha256")
        .update(original.token)
        .digest("hex");
      await expect(
        acceptPartnerInvitation(recipient, originalDigest),
      ).rejects.toThrow("NOT_FOUND");
      await Membership.deleteOne({ userId: user._id });
      await expect(acceptPartnerInvitation(recipient, digest)).rejects.toThrow(
        "LINK_EXPIRED",
      );
      expect(String((await WorkspaceInvitation.findById(id))?.consumedBy)).toBe(
        recipient.id,
      );
    }, 20000);

    it("caps expiry, retains expired history and blocks unavailable weddings", async () => {
      const expiresAt = new Date(Date.now() + day);
      await Wedding.updateOne({ _id: weddingId }, { expiresAt });
      const { invitation, id, token } = await issue();
      expect(invitation.expiresAt).toEqual(expiresAt);
      await WorkspaceInvitation.updateOne(
        { _id: id },
        { expiresAt: new Date(0) },
      );
      expect((await latestPartnerInvitation(actor, weddingId))?.state).toBe(
        "EXPIRED",
      );
      await expect(previewPartnerInvitation(token)).rejects.toThrow(
        "LINK_EXPIRED",
      );
      const fresh = await issue();
      await Wedding.updateOne({ _id: weddingId }, { status: "DELETING" });
      await expect(previewPartnerInvitation(fresh.token)).rejects.toThrow(
        "LINK_EXPIRED",
      );
      await expect(prepareResend(actor, weddingId, fresh.id)).rejects.toThrow(
        "WORKSPACE_UNAVAILABLE",
      );
    });
  },
);
