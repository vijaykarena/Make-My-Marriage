import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const id = { type: Schema.Types.ObjectId, required: true };
const vendor = new Schema(
  {
    weddingId: id,
    createdBy: id,
    updatedBy: id,
    source: { type: String, default: "MANUAL" },
    userEnteredDetails: { name: { type: String, required: true } },
    category: { type: String, required: true },
    status: { type: String, default: "SHORTLISTED" },
    eventIds: [Schema.Types.ObjectId],
    documentAssetIds: [Schema.Types.ObjectId],
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
);
vendor.index({ weddingId: 1, status: 1 });
export const Vendor =
  (mongoose.models.Vendor as Model<InferSchemaType<typeof vendor>>) ||
  mongoose.model("Vendor", vendor);
