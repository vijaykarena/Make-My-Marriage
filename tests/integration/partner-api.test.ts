import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connect, User } from "@/modules/auth/db";
import { createWedding } from "@/modules/wedding/service";
import { previewPartnerInvitation } from "@/modules/wedding/partner-invitations/service";
import { dispatchInvitation } from "@/modules/wedding/partner-invitations/email";
import {
  POST as create,
  GET as list,
} from "@/app/api/v1/weddings/[weddingId]/partner-invitations/route";
import { POST as resend } from "@/app/api/v1/weddings/[weddingId]/partner-invitations/[invitationId]/resend/route";
import { POST as copy } from "@/app/api/v1/weddings/[weddingId]/partner-invitations/[invitationId]/copy-link/route";
import { DELETE as revoke } from "@/app/api/v1/weddings/[weddingId]/partner-invitations/[invitationId]/route";
import { GET as members } from "@/app/api/v1/weddings/[weddingId]/members/route";

const actor = { id: "", version: 0 };
const queue: Array<() => Promise<void>> = [];
vi.mock("@/modules/auth/session", () => ({ currentUser: async () => actor }));
vi.mock("next/server", () => ({
  after: (work: () => Promise<void>) => queue.push(work),
}));
const { INVITATION_TEST_DB, MONGODB_DB_NAME, MONGODB_URI } = process.env;
const origin = "https://wedding.example.test";
const body = { targetEmail: "partner@example.test" };
let weddingId: string;
const send = vi.fn();
function request(
  data: unknown,
  key: string = randomUUID(),
  expected = actor.id,
  method = "POST",
) {
  return new Request(origin + "/api/v1/weddings", {
    method,
    headers: {
      origin,
      "Content-Type": "application/json",
      "Idempotency-Key": key,
      "X-Expected-Account-Id": expected,
    },
    body: JSON.stringify(data),
  });
}
function context(invitationId?: string) {
  return { params: Promise.resolve({ weddingId, invitationId }) };
}
function get(query = "") {
  return list(new Request(origin + "/invitations" + query), context());
}

describe.skipIf(!INVITATION_TEST_DB)("partner management routes", () => {
  beforeAll(async () => {
    if (
      !/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=test\w+$/.test(
        MONGODB_URI ?? "",
      ) ||
      !/^wedding_test_[a-f0-9]{32}$/.test(INVITATION_TEST_DB ?? "") ||
      INVITATION_TEST_DB !== MONGODB_DB_NAME
    )
      throw Error("Use the isolated test runner");
    vi.stubGlobal("fetch", send);
    vi.stubEnv("APP_BASE_URL", origin);
    vi.stubEnv("BREVO_API_KEY", "test-only");
    vi.stubEnv("BREVO_SENDER_EMAIL", "owner@example.test");
    vi.stubEnv("EMAIL_ENABLED", "true");
    await connect();
    const user = await User.findOne({
      emailNormalized: "anil@example.test",
    }).orFail();
    actor.id = String(user._id);
    const wedding = await createWedding(
      actor,
      {
        partner: "groom",
        groom: { name: "Anil" },
        bride: { name: "Maya" },
        city: "Surat",
        title: "Test wedding",
        primaryDate: "2099-02-12",
      },
      randomUUID(),
    );
    weddingId = wedding.id;
  }, 20000);
  afterAll(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await mongoose.disconnect();
  });
  it("requires the right account, strict input and a valid key", async () => {
    expect(
      (await create(request(body, randomUUID(), "other"), context())).status,
    ).toBe(409);
    expect(
      (await create(request({ ...body, role: "ADMIN" }), context())).status,
    ).toBe(422);
    expect((await create(request(body, "bad"), context())).status).toBe(422);
    expect(
      (await members(new Request(origin + "/members?role=ADMIN"), context()))
        .status,
    ).toBe(200);
    expect(send).not.toHaveBeenCalled();
  });
  it("queues only once, keeps the working link after rejection, rotates and revokes", async () => {
    const key = randomUUID();
    const res = await create(request(body, key), context());
    expect(res.status).toBe(201);
    const { data } = await res.json();
    expect(data.invitation.emailState).toBe("QUEUED");
    expect(data).not.toHaveProperty("link");
    const id = data.invitation.id;
    const ctx = context(id);
    send.mockImplementationOnce(async (_url, init) => {
      const { textContent } = JSON.parse(init.body);
      const token = textContent.split("#token=")[1].split(/\s/)[0];
      await expect(previewPartnerInvitation(token)).resolves.toBeDefined();
      return Response.json({ messageId: "receipt" }, { status: 201 });
    });
    await queue.shift()!();
    expect(send).toHaveBeenCalledTimes(1);
    const message = JSON.parse(send.mock.calls[0][1].body);
    expect(message.to).toEqual([{ email: body.targetEmail }]);
    const token = message.textContent.split("#token=")[1].split(/\s/)[0];
    await expect(previewPartnerInvitation(token)).resolves.toBeDefined();
    const acceptedVersion = (await (await get("?state=PENDING")).json()).data[0]
      .linkVersion;
    expect((await create(request(body, key), context())).status).toBe(201);
    expect(
      (await create(request({ ...body, sendEmail: false }, key), context()))
        .status,
    ).toBe(409);
    expect(queue).toHaveLength(0);
    await dispatchInvitation(id, 1);
    expect(send).toHaveBeenCalledTimes(1);
    expect((await resend(request({}), ctx)).status).toBe(200);
    send.mockResolvedValueOnce(new Response(null, { status: 400 }));
    await queue.shift()!();
    expect(
      (await (await get("?state=PENDING")).json()).data[0].emailState,
    ).toBe("FAILED");
    await expect(previewPartnerInvitation(token)).resolves.toBeDefined();
    expect(
      (await (await get("?state=PENDING")).json()).data[0].linkVersion,
    ).toBe(acceptedVersion);
    const copyKey = randomUUID();
    const copied = await copy(request({ confirmRotation: true }, copyKey), ctx);
    const link = (await copied.json()).data.link;
    expect(link).toMatch(
      /^https:\/\/wedding\.example\.test\/partner-invitation#token=/,
    );
    expect(
      (await copy(request({ confirmRotation: true }, copyKey), ctx)).status,
    ).toBe(409);
    await expect(previewPartnerInvitation(token)).rejects.toThrow("NOT_FOUND");
    await expect(
      previewPartnerInvitation(link.split("=")[1]),
    ).resolves.toBeDefined();
    await resend(request({}), ctx);
    expect(
      (await revoke(request({ confirm: true }, "", actor.id, "DELETE"), ctx))
        .status,
    ).toBe(204);
    await queue.shift()!();
    expect(send).toHaveBeenCalledTimes(2);
    await expect(previewPartnerInvitation(link.split("=")[1])).rejects.toThrow(
      "NOT_FOUND",
    );
    const manual = await create(
      request({ ...body, sendEmail: false }),
      context(),
    );
    const manualData = (await manual.json()).data;
    expect(manualData.link).toContain("#token=");
    const first = await (await get("?limit=1")).json();
    const cursor = first.meta.page.nextCursor;
    expect(first.data).toHaveLength(1);
    expect((await (await get("?cursor=" + cursor)).json()).data[0].id).toBe(id);
    expect((await get("?state=PENDING&cursor=" + cursor)).status).toBe(400);
    expect((await get("?cursor=" + cursor + "x")).status).toBe(400);
    const next = context(manualData.invitation.id);
    expect((await resend(request({}), next)).status).toBe(200);
    send.mockRejectedValueOnce(new Error("timeout"));
    await queue.shift()!();
    expect(
      (await (await get("?state=PENDING")).json()).data[0].emailState,
    ).toBe("UNKNOWN");
    await expect(
      previewPartnerInvitation(manualData.link.split("=")[1]),
    ).resolves.toBeDefined();
    const uncertainMessage = JSON.parse(send.mock.lastCall![1].body);
    const uncertainToken = uncertainMessage.textContent
      .split("#token=")[1]
      .split(/\s/)[0];
    await expect(
      previewPartnerInvitation(uncertainToken),
    ).resolves.toBeDefined();
    expect((await resend(request({}), next)).status).toBe(200);
    expect((await resend(request({}), next)).status).toBe(429);
  }, 30000);
});
