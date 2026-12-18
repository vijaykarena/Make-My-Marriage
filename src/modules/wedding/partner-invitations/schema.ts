import { z } from "zod";
import { email } from "@/modules/auth/schema";

export const createInvitationInput = z.strictObject({
  targetEmail: email.transform((value) => value.toLowerCase()),
  sendEmail: z.boolean().default(true),
});
export const resendInput = z.strictObject({
  sendEmail: z.boolean().default(true),
});
export const copyLinkInput = z.strictObject({
  confirmRotation: z.literal(true),
});
export const revokeInput = z.strictObject({ confirm: z.literal(true) });
export const invitationToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const tokenInput = z.strictObject({ token: invitationToken });
