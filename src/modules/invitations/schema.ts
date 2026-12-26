import { z } from "zod";
import { WeddingError } from "../wedding/service";
import { id } from "../guests/schema";
const revision = { expectedInvitationRevision: z.int().nonnegative() };
export const deadline = z.strictObject({
  ...revision,
  rsvpDeadlineAt: z.iso.datetime({ offset: true }).nullable(),
});
export const confirm = z.strictObject({ confirm: z.literal(true) });
export const empty = z.strictObject({});
export const exchange = z.strictObject({
  token: z.string().regex(/^[a-zA-Z0-9_-]{43}$/),
});
export const answer = z
  .strictObject({
    eventId: id,
    decision: z.enum(["ATTENDING", "DECLINED"]),
    attendeeCount: z.int().min(0).max(100),
  })
  .refine((row) =>
    row.decision === "ATTENDING"
      ? row.attendeeCount > 0
      : row.attendeeCount === 0,
  );
const answers = z
  .array(answer)
  .min(1)
  .max(20)
  .refine(
    (rows) => new Set(rows.map((row) => row.eventId)).size === rows.length,
  );
export const submit = z.strictObject({
  ...revision,
  answers,
  confirmed: z.literal(true),
});
export const correction = z.strictObject({
  ...revision,
  answers,
  reason: z.string().trim().min(1).max(500),
  confirmFinalSubmission: z.literal(true).optional(),
});
export const bulk = z.strictObject({
  ids: z
    .array(id)
    .min(1)
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length),
  mode: z.enum(["SEND", "REMIND"]),
});
export type Answer = z.infer<typeof answer>;
export type Submission = z.infer<typeof submit> | z.infer<typeof correction>;
export function parse<T>(schema: z.ZodType<T>, input: unknown) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new WeddingError(422, "INVALID_INPUT");
  return parsed.data;
}
