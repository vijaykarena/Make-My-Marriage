import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";
const id = { type: Schema.Types.ObjectId, required: true };
const event = new Schema(
  {
    weddingId: id,
    createdBy: id,
    updatedBy: id,
    albumId: id,
    revision: { type: Number, default: 0 },
    type: { type: String, required: true },
    name: { type: String, required: true },
    localDate: { type: String, required: true },
    timezone: { type: String, required: true },
    startAt: { type: Date, required: true },
    endAt: Date,
    effectiveEndAt: { type: Date, required: true },
    cancelledAt: { type: Date, default: null },
    venueName: { type: String, required: true },
    address: { type: String, required: true },
    mapsUrl: String,
    dressCode: String,
    description: String,
  },
  { timestamps: true },
);
event.index({ weddingId: 1, startAt: 1, _id: 1 });
export type EventRecord = InferSchemaType<typeof event>;
export const WeddingEvent =
  (mongoose.models.WeddingEvent as Model<EventRecord>) ||
  mongoose.model("WeddingEvent", event, "events");
const album = new Schema(
  {
    weddingId: id,
    createdBy: id,
    eventId: Schema.Types.ObjectId,
    name: { type: String, required: true },
    kind: { type: String, enum: ["EVENT", "CUSTOM"], required: true },
    status: { type: String, default: "ACTIVE" },
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
);
album.index(
  { weddingId: 1, eventId: 1 },
  { unique: true, partialFilterExpression: { kind: "EVENT" } },
);
export const Album =
  (mongoose.models.Album as Model<InferSchemaType<typeof album>>) ||
  mongoose.model("Album", album);
const receipt = new Schema({
  _id: String,
  digest: String,
  weddingId: id,
  eventId: id,
  expiresAt: { type: Date, expires: 0 },
});
export const EventReceipt =
  (mongoose.models.EventReceipt as Model<InferSchemaType<typeof receipt>>) ||
  mongoose.model("EventReceipt", receipt);
