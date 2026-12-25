import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const id = { type: Schema.Types.ObjectId, required: true };
const payment = new Schema({
  amountPaise: { type: Number, required: true },
  paymentDate: { type: String, required: true },
  payerName: { type: String, required: true },
  payerUserId: Schema.Types.ObjectId,
  method: {
    type: String,
    required: true,
    enum: ["CASH", "UPI", "BANK_TRANSFER", "CARD", "OTHER"],
  },
  kind: {
    type: String,
    enum: ["ADVANCE", "INSTALLMENT", "OTHER"],
    default: "OTHER",
  },
  notes: String,
  recordedBy: id,
  recordedAt: { type: Date, default: Date.now },
  updatedBy: Schema.Types.ObjectId,
  updatedAt: Date,
});
const expense = new Schema(
  {
    weddingId: id,
    createdBy: id,
    updatedBy: id,
    title: { type: String, required: true },
    category: { type: String, required: true },
    categoryNormalized: { type: String, required: true },
    eventId: Schema.Types.ObjectId,
    vendorId: Schema.Types.ObjectId,
    amountPaise: { type: Number, required: true },
    paidPaise: { type: Number, default: 0 },
    expenseDate: { type: String, required: true },
    dueAt: Date,
    notes: String,
    receiptReference: String,
    payments: [payment],
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
);
expense.index({ weddingId: 1, expenseDate: -1, _id: -1 });
expense.index({ weddingId: 1, amountPaise: -1, _id: -1 });
expense.index({ weddingId: 1, eventId: 1 });
expense.index({ weddingId: 1, vendorId: 1 });
export type ExpenseRecord = InferSchemaType<typeof expense>;
export const Expense =
  (mongoose.models.Expense as Model<ExpenseRecord>) ||
  mongoose.model("Expense", expense);

const receipt = new Schema({
  _id: String,
  digest: String,
  weddingId: id,
  expenseId: id,
  paymentId: Schema.Types.ObjectId,
  expiresAt: { type: Date, expires: 0 },
});
export const ExpenseReceipt =
  (mongoose.models.ExpenseReceipt as Model<InferSchemaType<typeof receipt>>) ||
  mongoose.model("ExpenseReceipt", receipt);
