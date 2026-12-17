import { beforeEach, test, expect, vi } from "vitest";
import argon2 from "argon2";
import { consume, dispatch } from "@/modules/auth/links";
import { hash } from "@/modules/auth/session";

const mocks = vi.hoisted(() => ({
  revoke: vi.fn(),
  send: vi.fn(),
  save: vi.fn(),
  job: vi.fn(),
  claim: vi.fn(),
  update: vi.fn(),
  session: {},
}));
vi.mock("mongoose", () => ({
  default: {
    connection: {
      transaction: (run: (session: object) => unknown) => run(mocks.session),
    },
  },
}));
vi.mock("@/modules/auth/db", () => ({
  Token: class {
    static exists = async () => true;
    static findOneAndUpdate = mocks.claim;
    static updateMany = mocks.revoke;
    save = mocks.save;
  },
  Mail: { findOneAndUpdate: mocks.job, updateOne: vi.fn() },
  User: {
    updateOne: mocks.update,
    findOneAndUpdate: async () => ({
      _id: "user",
      email: "owner@example.org",
      emailNormalized: "owner@example.org",
      sessionVersion: 1,
    }),
  },
}));

vi.mock("@/integrations/brevo", () => ({ sendAccountEmail: mocks.send }));
beforeEach(() => {
  vi.resetAllMocks();
});
test("verification replaces a legacy pending hash and rejects a second claim", async () => {
  const input = { token: "t".repeat(43), password: "owner-password" };
  const legacy = await hash("old-password");
  mocks.claim
    .mockResolvedValueOnce({
      userId: "pending",
      targetEmail: "me@example.org",
      sessionVersionAtIssue: 0,
    })
    .mockResolvedValueOnce(null);
  mocks.update.mockResolvedValue({ modifiedCount: 1 });
  expect(await consume(input)).toBe(true);
  const [filter, change, options] = mocks.update.mock.calls[0];
  expect(filter).toMatchObject({
    _id: "pending",
    verifiedAt: null,
    sessionVersion: 0,
    emailNormalized: "me@example.org",
  });
  expect(options.session).toBe(mocks.session);
  expect(mocks.claim.mock.calls[0][2].session).toBe(mocks.session);
  expect(mocks.claim.mock.calls[0][0]).toMatchObject({
    purpose: "VERIFY_EMAIL",
    consumedAt: null,
    revokedAt: null,
  });
  expect(change.$set.verifiedAt).toBeInstanceOf(Date);
  expect(change.$inc.sessionVersion).toBe(1);
  const account = { passwordHash: legacy, ...change.$set };
  expect(await argon2.verify(account.passwordHash, input.password)).toBe(true);
  expect(await argon2.verify(account.passwordHash, "old-password")).toBe(false);
  expect(await consume(input)).toBe(false);
  expect(mocks.update).toHaveBeenCalledTimes(1);
});

test.each(["VERIFY_EMAIL", "RESET_PASSWORD"])(
  "%s keeps previous links until successful use",
  async (purpose) => {
    vi.stubEnv("APP_BASE_URL", "https://example.org");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.job.mockResolvedValue({ purpose, userId: "user", version: 1 });
      mocks.send.mockRejectedValueOnce(new Error("provider unavailable"));
      await dispatch("failed");
      expect(mocks.send).toHaveBeenCalledOnce();
      expect(mocks.revoke).not.toHaveBeenCalled();

      // The first delivery finishes after the second one.
      const first = Promise.withResolvers<void>();
      const started = Promise.withResolvers<void>();
      mocks.send.mockImplementationOnce(() => {
        started.resolve();
        return first.promise;
      });
      const delayed = dispatch("delayed");
      await started.promise;
      await dispatch("newer");
      first.resolve();
      await delayed;
      expect(mocks.save).toHaveBeenCalledTimes(3);
      expect(mocks.revoke).not.toHaveBeenCalled();

      const original = { token: "o".repeat(43) };
      const input =
        purpose === "VERIFY_EMAIL"
          ? { ...original, password: "my-secret" }
          : { ...original, newPassword: "my-secret" };
      mocks.claim.mockResolvedValue({
        userId: "user",
        targetEmail: "owner@example.org",
        sessionVersionAtIssue: 1,
      });
      mocks.update
        .mockResolvedValueOnce({ modifiedCount: 0 })
        .mockResolvedValueOnce({ modifiedCount: 1 });
      expect(await consume(input)).toBe(false);
      expect(mocks.revoke).not.toHaveBeenCalled();
      expect(await consume(input)).toBe(true);
      expect(mocks.revoke).toHaveBeenCalledExactlyOnceWith(
        {
          userId: "user",
          purpose,
          sessionVersionAtIssue: 1,
          consumedAt: null,
          revokedAt: null,
        },
        { revokedAt: expect.any(Date) },
        { session: mocks.session },
      );
    } finally {
      log.mockRestore();
      vi.unstubAllEnvs();
    }
  },
);
