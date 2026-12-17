import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";
const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true, unique: true },
  weddingId: { type: Schema.Types.ObjectId, required: true },
  role: { type: String, enum: ["ADMIN", "MANAGER"], required: true },
  adminSlot: { type: Number, enum: [1, 2] },
  joinedAt: { type: Date, default: Date.now },
  fenceVersion: { type: Number, default: 0 },
});
schema.pre("validate", function () {
  if ((this.role === "ADMIN") !== (this.adminSlot != null))
    this.invalidate("adminSlot", "Only admins must have a slot.");
});
schema.index({ weddingId: 1, role: 1 });
schema.index(
  { weddingId: 1, adminSlot: 1 },
  { unique: true, partialFilterExpression: { role: "ADMIN" } },
);
export const Membership =
  (mongoose.models.Membership as Model<InferSchemaType<typeof schema>>) ||
  mongoose.model("Membership", schema);
