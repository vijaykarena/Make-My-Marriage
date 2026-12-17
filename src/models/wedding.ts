import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";
import { timezone } from "@/modules/wedding/utils";
const person = new Schema(
  { name: { type: String, required: true, maxlength: 120 } },
  { _id: false },
);
const zero = { type: Number, default: 0 };
const flag = { type: Boolean, default: false };
const schema = new Schema(
  {
    title: { type: String, required: true, maxlength: 160 },
    bride: { type: person, required: true },
    groom: { type: person, required: true },
    city: { type: String, required: true, maxlength: 120 },
    primaryDate: { type: String, required: true },
    timezone: { type: String, default: timezone },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    status: { type: String, enum: ["ACTIVE", "DELETING"], default: "ACTIVE" },
    finalEventEndAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    lifecycleVersion: zero,
    writeFence: zero,
    mediaUsedBytes: zero,
    mediaReservedBytes: zero,
    mediaLimitBytes: { type: Number, default: 250000000 },
    galleryDeleting: flag,
    galleryGeneration: zero,
    onboarding: {
      eventsReviewed: flag,
      checklistReviewed: flag,
      managersReviewed: flag,
    },
    creationKey: { type: String, required: true },
    creationDigest: { type: String, required: true },
  },
  { timestamps: true },
);
schema.index({ status: 1, expiresAt: 1 });
export type WeddingRecord = InferSchemaType<typeof schema>;
export const Wedding =
  (mongoose.models.Wedding as Model<WeddingRecord>) ||
  mongoose.model("Wedding", schema);
