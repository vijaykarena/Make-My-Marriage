import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const id = { type: Schema.Types.ObjectId, required: true };
const guest = new Schema(
  {
    weddingId: id,
    createdBy: id,
    updatedBy: id,
    invitationId: id,
    name: { type: String, required: true },
    nameNormalized: { type: String, required: true },
    kind: { type: String, enum: ["INDIVIDUAL", "FAMILY"], required: true },
    side: {
      type: String,
      enum: ["BRIDE", "GROOM", "MUTUAL"],
      default: "MUTUAL",
    },
    contactName: String,
    email: String,
    emailNormalized: String,
    phone: String,
    phoneNormalized: String,
    category: String,
    categoryNormalized: String,
    notes: String,
    invitedCount: { type: Number, required: true },
    eventIds: [Schema.Types.ObjectId],
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
);
guest.index({ weddingId: 1, nameNormalized: 1, _id: 1 });
guest.index({ weddingId: 1, eventIds: 1 });
guest.index({ weddingId: 1, emailNormalized: 1 });
guest.index({ weddingId: 1, phoneNormalized: 1 });
export type GuestRecord = InferSchemaType<typeof guest>;
export const Guest =
  (mongoose.models.Guest as Model<GuestRecord>) ||
  mongoose.model("Guest", guest);

// A guest starts with a private invitation record. Sharing a link is a separate action.
const invitation = new Schema(
  {
    weddingId: id,
    guestId: id,
    issuedBy: id,
    invitedEventIds: [Schema.Types.ObjectId],
    invitedCountSnapshot: { type: Number, required: true },
    invitationRevision: { type: Number, default: 0 },
    rsvpState: {
      type: String,
      enum: ["PENDING", "SUBMITTED"],
      default: "PENDING",
    },
    emailState: { type: String, default: "NOT_SENT" },
    emailVersion: { type: Number, default: 0 },
    lastEmailAt: Date,
    tokenHash: { type: String, select: false },
    tokenCiphertext: { type: String, select: false },
    tokenVersion: { type: Number, default: 0 },
    rsvpDeadlineAt: Date,
    submissionDigest: { type: String, select: false },
    lastCorrectedAt: Date,
    lastCorrectedBy: Schema.Types.ObjectId,
    revokedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    responses: {
      type: [
        new Schema(
          {
            eventId: id,
            attendeeCount: { type: Number, required: true },
            decision: {
              type: String,
              required: true,
              enum: ["ATTENDING", "DECLINED"],
            },
            source: { type: String, enum: ["GUEST", "MEMBER"], required: true },
            recordedAt: { type: Date, required: true },
            recordedBy: Schema.Types.ObjectId,
            correctionReason: String,
            inactiveAt: Date,
          },
          { _id: false },
        ),
      ],
      default: [],
    },
  },
  { timestamps: true },
);
invitation.index({ weddingId: 1, guestId: 1 }, { unique: true });
invitation.index(
  { tokenHash: 1 },
  { unique: true, partialFilterExpression: { tokenHash: { $type: "string" } } },
);
invitation.index({ weddingId: 1, invitedEventIds: 1 });
export type GuestInvitationRecord = InferSchemaType<typeof invitation>;
export const GuestInvitation =
  (mongoose.models.GuestInvitation as Model<GuestInvitationRecord>) ||
  mongoose.model("GuestInvitation", invitation, "guestInvitations");
const receipt = new Schema({
  _id: String,
  digest: String,
  guestId: id,
  weddingId: id,
  expiresAt: { type: Date, expires: 0 },
  tokenVersion: Number,
  emailVersion: Number,
});
export const GuestReceipt =
  (mongoose.models.GuestReceipt as Model<InferSchemaType<typeof receipt>>) ||
  mongoose.model("GuestReceipt", receipt);

const batchReceipt = new Schema({
  _id: String,
  digest: { type: String, required: true },
  weddingId: id,
  expiresAt: { type: Date, required: true, expires: 0 },
});
export const GuestBatchReceipt =
  (mongoose.models.GuestBatchReceipt as Model<
    InferSchemaType<typeof batchReceipt>
  >) || mongoose.model("GuestBatchReceipt", batchReceipt);
