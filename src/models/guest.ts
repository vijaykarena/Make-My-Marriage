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
    revokedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    responses: {
      type: [
        new Schema(
          {
            eventId: id,
            attendeeCount: { type: Number, required: true },
            decision: { type: String, required: true },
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
});
export const GuestReceipt =
  (mongoose.models.GuestReceipt as Model<InferSchemaType<typeof receipt>>) ||
  mongoose.model("GuestReceipt", receipt);
