import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connect, Mail, User } from "@/modules/auth/db";
import { handleAuthRequest } from "@/modules/auth/handle-request";

// Exercise the real queue and limits without running email delivery.
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/integrations/brevo", () => ({ mailEnabled: () => true }));

const { INVITATION_TEST_DB, MONGODB_DB_NAME, MONGODB_URI } = process.env;

async function register(email: string, name: string) {
  const origin = process.env.APP_BASE_URL!;
  const request = new Request(origin + "/api/v1/auth/register", {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify({ email, name }),
  });
  return (await handleAuthRequest(request, "register")).status;
}

describe.skipIf(!INVITATION_TEST_DB)("registration retries", () => {
  beforeAll(async () => {
    if (
      !/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=test\w+$/.test(
        MONGODB_URI ?? "",
      ) ||
      !/^wedding_test_[a-f0-9]{32}$/.test(INVITATION_TEST_DB ?? "") ||
      MONGODB_DB_NAME !== INVITATION_TEST_DB
    )
      throw Error("Use the isolated test runner");
    await connect();
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  it("queues fresh verification without replacing the profile or bypassing limits", async () => {
    const email = "Retry@example.test";
    expect(await register(email, "Original")).toBe(202);
    const user = await User.findOne({ email }).orFail();
    const jobs = { userId: user._id, purpose: "VERIFY_EMAIL" as const };
    await Mail.updateOne(jobs, { state: "unknown" });
    expect(await register(email.toLowerCase(), "Replacement")).toBe(202);
    expect(await Mail.countDocuments({ ...jobs, state: "pending" })).toBe(1);
    expect(await User.findById(user._id)).toMatchObject({
      name: "Original",
      email,
      verifiedAt: null,
    });
    for (let i = 0; i < 3; i++)
      expect(await register(email, "Retry")).toBe(202);
    expect(await register(email, "Retry")).toBe(429);
    expect(await Mail.countDocuments(jobs)).toBe(5);
  });

  it("keeps verified and suspended accounts out of the queue", async () => {
    for (const status of ["ACTIVE", "SUSPENDED"]) {
      const email = status.toLowerCase() + "@example.test";
      const user = await User.create({
        email,
        emailNormalized: email,
        name: "Existing",
        status,
        verifiedAt: status === "ACTIVE" ? new Date() : null,
      });
      expect(await register(email, "Replacement")).toBe(202);
      expect(await Mail.countDocuments({ userId: user._id })).toBe(0);
    }
  });
});
