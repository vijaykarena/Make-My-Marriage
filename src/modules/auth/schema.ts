import { z } from "zod";
export const email = z.string().trim().max(254).pipe(z.email());
const credential = z.string().max(128).regex(/\S/);
export const password = credential.min(6);
const token = z.string().regex(/^[\w-]{43}$/);
export const login = z.object({ email, password: credential });
export const requests = {
  register: z.strictObject({
    email,
    name: z.string().trim().min(1).max(120),
  }),
  "resend-verification": z.strictObject({ email }),
  "forgot-password": z.strictObject({ email }),
  verify: z.strictObject({ token, password }),
  "reset-password": z.strictObject({ token, newPassword: password }),
};
export type Action = keyof typeof requests;
export type Input = z.infer<(typeof requests)[Action]>;
