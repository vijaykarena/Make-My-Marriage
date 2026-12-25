import { createHash } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { connect } from "@/lib/db";
import { Expense, ExpenseReceipt, type ExpenseRecord } from "@/models/expense";
import { Vendor } from "@/models/vendor";
import { WeddingEvent } from "@/models/event";
import { Membership } from "@/models/membership";
import { lockMember, type Actor } from "../wedding/guards";
import { WeddingError } from "../wedding/service";
import { balance, categoryKey, paymentStatus } from "./money";
import type { Action } from "./schema";

export function expenseView(
  row: ExpenseRecord & { _id: mongoose.Types.ObjectId },
) {
  const amounts = balance(row.amountPaise, row.paidPaise);
  return {
    id: String(row._id),
    title: row.title,
    category: row.category,
    expenseDate: row.expenseDate,
    eventId: row.eventId?.toString(),
    vendorId: row.vendorId?.toString(),
    dueAt: row.dueAt?.toISOString(),
    notes: row.notes,
    receiptReference: row.receiptReference,
    ...amounts,
    paymentStatus: paymentStatus(amounts),
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    payments: row.payments.map((p) => ({
      id: String(p._id),
      amountPaise: p.amountPaise,
      paymentDate: p.paymentDate,
      payerName: p.payerName,
      payerUserId: p.payerUserId?.toString(),
      method: p.method,
      kind: p.kind,
      notes: p.notes,
      recordedBy: String(p.recordedBy),
      recordedAt: p.recordedAt.toISOString(),
      updatedAt: p.updatedAt?.toISOString(),
    })),
  };
}
export type ExpenseView = ReturnType<typeof expenseView>;
export type Payment = ExpenseView["payments"][number];
export async function getExpense(
  weddingId: string,
  id: string,
  session?: ClientSession,
) {
  const row = await Expense.findOne({ weddingId, _id: id }).session(
    session ?? null,
  );
  if (!row) throw new WeddingError(404, "NOT_FOUND");
  return row;
}
export async function vendors(weddingId: string) {
  const rows = await Vendor.find({ weddingId })
    .select("userEnteredDetails.name")
    .sort({ "userEnteredDetails.name": 1 })
    .lean();
  return rows.map((row) => ({
    id: String(row._id),
    name: row.userEnteredDetails?.name ?? "Vendor",
  }));
}
export async function saveVendor(
  actor: Actor,
  weddingId: string,
  name: string,
  category: string,
) {
  await connect();
  await Vendor.init();
  return mongoose.connection.transaction(async (session) => {
    const { user } = await lockMember(actor, weddingId, session);
    const existing = await Vendor.findOne({
      weddingId,
      "userEnteredDetails.name": name,
    }).session(session);
    if (existing) return { id: String(existing._id), name };
    const [vendor] = await Vendor.create(
      [
        {
          weddingId,
          userEnteredDetails: { name },
          category,
          createdBy: user._id,
          updatedBy: user._id,
        },
      ],
      { session },
    );
    return { id: String(vendor._id), name };
  });
}
function hash(input: unknown) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}
function result(
  row: ExpenseRecord & { _id: mongoose.Types.ObjectId },
  paymentId?: string,
) {
  const expense = expenseView(row);
  if (!paymentId) return expense;
  const payment = expense.payments.find((item) => item.id === paymentId);
  if (!payment) throw new WeddingError(404, "NOT_FOUND");
  return { expense, payment };
}
export async function changeExpense(
  actor: Actor,
  weddingId: string,
  id: string,
  request: Action,
  key: string,
  paymentId = "",
) {
  await connect();
  await Promise.all([Expense.init(), ExpenseReceipt.init()]);
  const { action, body } = request;
  const scope = hash([actor.id, weddingId, action, id, paymentId, key]);
  const digest = hash(body);
  return mongoose.connection.transaction(async (session) => {
    const { user } = await lockMember(actor, weddingId, session);
    const prior = await ExpenseReceipt.findById(scope).session(session);
    if (prior) {
      if (prior.digest !== digest)
        throw new WeddingError(409, "IDEMPOTENCY_CONFLICT");
      if (action === "delete") return;
      return result(
        await getExpense(weddingId, String(prior.expenseId), session),
        prior.paymentId?.toString(),
      );
    }
    const row =
      request.action === "create"
        ? new Expense({ ...request.body, weddingId, createdBy: user._id })
        : await getExpense(weddingId, id, session);
    if ("expectedRevision" in body && body.expectedRevision !== row.revision)
      throw new WeddingError(409, "STALE_REVISION");
    let addedId: string | undefined;
    if (request.action === "delete") {
      await row.deleteOne({ session });
    } else {
      if (request.action === "create" || request.action === "edit") {
        const { eventId, vendorId, category } = request.body;
        if (
          eventId &&
          (row.isNew || String(row.eventId) !== eventId) &&
          !(await WeddingEvent.exists({
            _id: eventId,
            weddingId,
            cancelledAt: null,
          }).session(session))
        )
          throw new WeddingError(422, "INVALID_EVENT");
        if (
          vendorId &&
          !(await Vendor.exists({ _id: vendorId, weddingId }).session(session))
        )
          throw new WeddingError(422, "INVALID_VENDOR");
        row.set(request.body);
        if (category) row.categoryNormalized = categoryKey(category);
      } else {
        if (
          "payerUserId" in body &&
          body.payerUserId &&
          !(await Membership.exists({
            weddingId,
            userId: body.payerUserId,
          }).session(session))
        )
          throw new WeddingError(422, "INVALID_PAYER");
        if (request.action === "addPayment") {
          if (row.payments.length >= 100)
            throw new WeddingError(422, "PAYMENT_LIMIT");
          const payment = row.payments.create({
            ...request.body,
            recordedBy: user._id,
          });
          row.payments.push(payment);
          addedId = String(payment._id);
        } else {
          const payment = row.payments.id(paymentId);
          if (!payment) throw new WeddingError(404, "NOT_FOUND");
          if (request.action === "removePayment") payment.deleteOne();
          else
            payment.set({
              ...request.body,
              updatedBy: user._id,
              updatedAt: new Date(),
            });
        }
      }
      row.paidPaise = row.payments.reduce((sum, p) => sum + p.amountPaise, 0);
      if (row.paidPaise > row.amountPaise)
        throw new WeddingError(
          422,
          action === "edit" ? "AMOUNT_BELOW_PAID" : "PAYMENT_EXCEEDS_BALANCE",
        );
      row.updatedBy = user._id;
      if (!row.isNew) row.revision++;
      await row.save({ session });
    }
    await ExpenseReceipt.create(
      [
        {
          _id: scope,
          weddingId,
          digest,
          expenseId: row._id,
          paymentId: addedId,
          expiresAt: new Date(Date.now() + 86400000),
        },
      ],
      { session },
    );
    if (action !== "delete") return result(row, addedId);
  });
}
