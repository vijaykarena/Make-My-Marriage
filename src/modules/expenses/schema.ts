import { z } from "zod";
import { maxPaise, statuses } from "./money";
const text = (max: number) => z.string().trim().min(1).max(max);
const id = z.string().regex(/^[a-f0-9]{24}$/);
const expense = z.strictObject({
  title: text(160),
  category: text(80),
  amountPaise: z.int().min(0).max(maxPaise),
  expenseDate: z.iso.date(),
  dueAt: z.iso.datetime({ offset: true }).nullish(),
  eventId: id.nullish(),
  vendorId: id.nullish(),
  notes: text(2000).nullish(),
  receiptReference: text(160).nullish(),
});
const payment = z.strictObject({
  amountPaise: z.int().min(1).max(maxPaise),
  paymentDate: z.iso.date(),
  payerName: text(120),
  payerUserId: id.nullish(),
  method: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CARD", "OTHER"]),
  kind: z.enum(["ADVANCE", "INSTALLMENT", "OTHER"]).optional(),
  notes: text(500).nullish(),
});
const revision = { expectedRevision: z.int().nonnegative() };
const remove = z.strictObject({ ...revision, confirm: z.literal(true) });
export const actions = {
  create: expense,
  edit: expense.partial().extend(revision),
  delete: remove,
  addPayment: payment.extend(revision),
  editPayment: payment.partial().extend(revision),
  removePayment: remove,
};
export type Action = {
  [K in keyof typeof actions]: {
    action: K;
    body: z.infer<(typeof actions)[K]>;
  };
}[keyof typeof actions];
export const newVendor = z.strictObject({
  name: text(160),
  category: text(80),
});
export const filters = z.strictObject({
  q: z.string().trim().max(160).optional(),
  category: text(80).optional(),
  eventId: id.optional(),
  vendorId: id.optional(),
  paymentStatus: z.enum(statuses).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  sort: z.enum(["dateDesc", "amountDesc"]).default("dateDesc"),
  limit: z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .transform(Number)
    .pipe(z.number().max(100))
    .default(25),
  cursor: z.string().optional(),
});
