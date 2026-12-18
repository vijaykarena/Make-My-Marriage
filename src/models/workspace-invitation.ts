import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema(
  {
    weddingId: { type: Schema.Types.ObjectId, required: true },
    purpose: { type: String, enum: ["PARTNER"], required: true },
    targetEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      required: true,
    },
    issuedBy: { type: Schema.Types.ObjectId, required: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    tokenVersion: { type: Number, default: 1, min: 1 },
    activeLinkVersion: { type: Number, min: 1 },
    pendingTokenHashes: { type: [String], select: false, default: undefined },
    pendingEmailTokens: {
      type: [
        new Schema(
          {
            hash: { type: String, required: true },
            version: { type: Number, required: true },
          },
          { _id: false },
        ),
      ],
      select: false,
      default: undefined,
    },
    expiresAt: { type: Date, required: true },
    revokedAt: Date,
    consumedAt: Date,
    consumedBy: {
      type: Schema.Types.ObjectId,
      required() {
        return !!this.consumedAt;
      },
    },
    emailState: {
      type: String,
      enum: [
        "NOT_SENT",
        "QUEUED",
        "SENDING",
        "ACCEPTED",
        "DELIVERED",
        "FAILED",
        "SUPPRESSED",
        "UNKNOWN",
      ],
      default: "NOT_SENT",
    },
  },
  { timestamps: true },
);

// Expired invitations are still part of the administrator's history.
schema.index({ weddingId: 1, purpose: 1, expiresAt: 1 });
schema.index({ pendingTokenHashes: 1 }, { sparse: true });
schema.index({ "pendingEmailTokens.hash": 1 }, { sparse: true });
export type InvitationRecord = InferSchemaType<typeof schema>;
const development = process.env.NODE_ENV === "development";
const cachedInvitation = mongoose.models.WorkspaceInvitation as
  Model<InvitationRecord> | undefined;
// Next.js can reload this module while Mongoose still holds the old schema.
export const WorkspaceInvitation: Model<InvitationRecord> =
  !development && cachedInvitation
    ? cachedInvitation
    : mongoose.model("WorkspaceInvitation", schema, "workspaceInvitations", {
        overwriteModels: development,
      });

// Keep retry receipts separate from invitation history. Never store a link here.
const receipt = new Schema({
  _id: { type: String, required: true },
  digest: { type: String, required: true },
  invitationId: { type: Schema.Types.ObjectId, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
});
export const InvitationReceipt =
  (mongoose.models.InvitationReceipt as Model<
    InferSchemaType<typeof receipt>
  >) || mongoose.model("InvitationReceipt", receipt, "invitationReceipts");
