import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";
import { createHmac } from "node:crypto";

function model<S extends Schema>(
  name: string,
  schema: S,
  collection: string,
): Model<InferSchemaType<S>> {
  return (
    (mongoose.models[name] as Model<InferSchemaType<S>>) ||
    mongoose.model(name, schema, collection)
  );
}
const requiredString = { type: String, required: true } as const;
const userId = { type: Schema.Types.ObjectId, required: true } as const;
const purpose = {
  type: String,
  enum: ["VERIFY_EMAIL", "RESET_PASSWORD"],
  required: true,
} as const;
const expiry = { type: Date, required: true, expires: 0 } as const;
export const User = model(
  "User",
  new Schema(
    {
      name: requiredString,
      email: requiredString,
      emailNormalized: { ...requiredString, unique: true },
      // Pending accounts have no password until the mailbox owner verifies.
      passwordHash: { type: String, select: false },
      verifiedAt: { type: Date, default: null },
      status: {
        type: String,
        enum: ["ACTIVE", "SUSPENDED", "DELETING"],
        default: "ACTIVE",
      },
      sessionVersion: { type: Number, default: 0 },
      passwordChangedAt: Date,
      writeFence: { type: Number, default: 0 },
    },
    { timestamps: true },
  ),
  "users",
);
export const Token = model(
  "AuthToken",
  new Schema(
    {
      userId,
      purpose,
      tokenHash: { ...requiredString, select: false, unique: true },
      targetEmail: requiredString,
      sessionVersionAtIssue: { type: Number, required: true },
      expiresAt: expiry,
      consumedAt: Date,
      revokedAt: Date,
    },
    { timestamps: true },
  ).index({ userId: 1, purpose: 1, createdAt: -1 }),
  "authTokens",
);
export const Mail = model(
  "AuthMail",
  new Schema(
    {
      userId,
      purpose,
      version: { type: Number, required: true },
      expiresAt: expiry,
      state: {
        type: String,
        enum: ["pending", "sending", "accepted", "obsolete", "unknown"],
        default: "pending",
      },
    },
    { timestamps: true },
  ),
  "authMailJobs",
);
const Counter = model(
  "AuthCounter",
  new Schema({ _id: requiredString, count: Number, expiresAt: expiry }),
  "authCounters",
);

let ready: Promise<unknown> | undefined;
export async function connect() {
  const { MONGODB_URI, MONGODB_DB_NAME, AUTH_SECRET, RATE_LIMIT_HMAC_SECRET } =
    process.env;
  if (
    !MONGODB_URI?.startsWith("mongodb+srv://") ||
    !MONGODB_DB_NAME ||
    !AUTH_SECRET ||
    !RATE_LIMIT_HMAC_SECRET
  )
    throw Error(
      "Configure MongoDB Atlas and the account secrets in .env.local",
    );
  ready ??= mongoose
    .connect(MONGODB_URI, {
      dbName: MONGODB_DB_NAME,
      serverSelectionTimeoutMS: 4000,
    })
    .then(() =>
      Promise.all([User.init(), Token.init(), Mail.init(), Counter.init()]),
    )
    .catch((error) => {
      ready = undefined;
      throw error;
    });
  await ready;
}
export async function limited(scope: string, key: string, max: number) {
  const window = 900000;
  const bucket = Math.floor(Date.now() / window);
  const _id = createHmac("sha256", process.env.RATE_LIMIT_HMAC_SECRET!)
    .update(JSON.stringify([scope, key, bucket]))
    .digest("hex");
  const result = await Counter.findOneAndUpdate(
    { _id },
    {
      $inc: { count: 1 },
      $setOnInsert: { expiresAt: new Date((bucket + 1) * window) },
    },
    { upsert: true, returnDocument: "after" },
  );
  return (result?.count ?? Infinity) > max;
}
export function clientAddress(headers: Headers) {
  return process.env.VERCEL
    ? headers.get("x-vercel-forwarded-for")?.split(",")[0] || "unknown"
    : "local";
}
