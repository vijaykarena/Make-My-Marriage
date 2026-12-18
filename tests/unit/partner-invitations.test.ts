import { expect, it } from "vitest";
import {
  createInvitationInput,
  copyLinkInput,
  revokeInput,
  resendInput,
  tokenInput,
} from "@/modules/wedding/partner-invitations/schema";

it("requires a valid partner email even for a manually shared link", () => {
  const targetEmail = "partner@example.test";
  expect(createInvitationInput.parse({ targetEmail })).toEqual({
    targetEmail,
    sendEmail: true,
  });
  for (const input of [
    { sendEmail: false },
    { targetEmail: " " },
    { targetEmail: "bad" },
    { targetEmail, role: "ADMIN" },
    { targetEmail, expiresAt: "2099-12-01" },
  ]) {
    expect(createInvitationInput.safeParse(input).success).toBe(false);
  }
});

it("requires explicit confirmations and prevents changing the recipient on resend", () => {
  expect(copyLinkInput.safeParse({ confirmRotation: false }).success).toBe(
    false,
  );
  expect(revokeInput.safeParse({ confirm: "true" }).success).toBe(false);
  expect(
    resendInput.safeParse({ targetEmail: "someone@example.test" }).success,
  ).toBe(false);
});

it("accepts only a token in a preview request", () => {
  const token = "a".repeat(43);
  expect(tokenInput.safeParse({ token }).success).toBe(true);
  expect(tokenInput.safeParse({ token: "bad" }).success).toBe(false);
  expect(tokenInput.safeParse({ token, weddingId: "other" }).success).toBe(
    false,
  );
});
