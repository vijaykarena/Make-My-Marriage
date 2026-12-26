import { z } from "zod";
import { importRowLimit } from "./batches";
import { email } from "../auth/schema";

export const kinds = ["INDIVIDUAL", "FAMILY"] as const;
export const sides = ["BRIDE", "GROOM", "MUTUAL"] as const;
export const categories = [
  "Family",
  "Friends",
  "Colleagues",
  "Neighbours",
  "Other",
];
export const id = z.string().regex(/^[a-f0-9]{24}$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const phone = text(32)
  .regex(/^\+?[0-9() .-]+$/)
  .refine((value) => /^\d{7,15}$/.test(value.replace(/\D/g, "")));
const contact = {
  name: text(160),
  email: email.nullish(),
  phone: phone.nullish(),
};
const fields = z.strictObject({
  ...contact,
  kind: z.enum(kinds),
  side: z.enum(sides),
  contactName: text(120).nullish(),
  category: text(80).nullish(),
  notes: text(2000).nullish(),
  invitedCount: z.int().min(1).max(100),
  eventIds: z
    .array(id)
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length),
});
export const guestInput = fields
  .extend({ side: fields.shape.side.default("MUTUAL") })
  .refine((row) => row.kind === "FAMILY" || row.invitedCount === 1, {
    path: ["invitedCount"],
    message: "An individual counts as one guest.",
  });
export const mergedInput = guestInput.strip();
export const createInput = guestInput.refine((row) => row.eventIds.length > 0, {
  path: ["eventIds"],
  message: "Select at least one ceremony.",
});
const revision = { expectedRevision: z.int().nonnegative() };
export const editInput = fields.partial().extend(revision);
export const deleteInput = z.strictObject({
  ...revision,
  confirm: z.literal(true),
});
export const duplicateInput = z.strictObject({
  ...contact,
  excludeId: id.optional(),
});
export const importInput = z
  .strictObject({
    rows: z.array(createInput).min(1).max(importRowLimit),
    acceptDuplicateRowIndexes: z
      .array(z.int().nonnegative())
      .max(importRowLimit)
      .default([]),
  })
  .refine((body) =>
    body.acceptDuplicateRowIndexes.every((index) => index < body.rows.length),
  );
export const bulkInput = z
  .strictObject({
    items: z
      .array(z.strictObject({ id, ...revision }))
      .min(1)
      .max(50),
    confirm: z.literal(true),
  })
  .refine(
    (body) =>
      new Set(body.items.map((item) => item.id)).size === body.items.length,
  );
export type GuestInput = z.infer<typeof guestInput>;
export type DuplicateHint = {
  guestId: string;
  name: string;
  matchedFields: string[];
};
export type PreviewRow = {
  rowIndex: number;
  input?: GuestInput;
  errors: { path: string; code: string; message: string }[];
  duplicateCandidates: DuplicateHint[];
};
export type BulkItem = {
  index: number;
  id?: string;
  status: "SUCCEEDED" | "SKIPPED" | "FAILED";
  code?: string;
};
export const filters = z.strictObject({
  q: z.string().trim().max(160).optional(),
  side: z.enum(sides).optional(),
  kind: z.enum(kinds).optional(),
  category: text(80).optional(),
  eventId: id.optional(),
  rsvpState: z.enum(["PENDING", "SUBMITTED"]).optional(),
  revoked: z.enum(["true", "false"]).optional(),
  emailState: z
    .enum([
      "NOT_SENT",
      "QUEUED",
      "SENDING",
      "ACCEPTED",
      "DELIVERED",
      "FAILED",
      "SUPPRESSED",
      "UNKNOWN",
    ])
    .optional(),
  sort: z.enum(["nameAsc", "createdDesc"]).default("nameAsc"),
  limit: z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .transform(Number)
    .pipe(z.number().max(100))
    .default(25),
  cursor: z.string().optional(),
});
export function normalize(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}
export function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length === 12 && digits.startsWith("91")
    ? digits.slice(2)
    : digits;
}
export function contactKeys(
  input: Pick<GuestInput, "name" | "email" | "phone">,
) {
  return {
    nameNormalized: normalize(input.name),
    emailNormalized: input.email?.toLowerCase(),
    phoneNormalized: input.phone ? normalizePhone(input.phone) : undefined,
  };
}
