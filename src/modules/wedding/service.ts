import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { connect } from "@/lib/db";
import { Membership } from "@/models/membership";
import { Wedding } from "@/models/wedding";
import { User } from "@/modules/auth/db";
import type { WeddingInput } from "./schema";
import { today, weddingDates } from "./utils";

export class WeddingError extends Error {
  constructor(
    public status: number,
    code: string,
    public details?: { newExpiresAt: Date },
  ) {
    super(code);
  }
}

export async function findWorkspace(userId: string, weddingId?: string) {
  await connect();
  const member = await Membership.findOne({
    userId,
    ...(weddingId ? { weddingId } : {}),
  }).lean();
  if (!member) return null;
  const wedding = await Wedding.findById(member.weddingId).lean();
  if (
    !wedding ||
    wedding.status !== "ACTIVE" ||
    wedding.expiresAt.getTime() <= Date.now()
  )
    throw new WeddingError(410, "WORKSPACE_UNAVAILABLE");
  return { wedding, role: member.role };
}

export type Workspace = NonNullable<Awaited<ReturnType<typeof findWorkspace>>>;

export function publicWedding({ wedding: w, role }: Workspace) {
  const {
    title,
    bride,
    groom,
    city,
    primaryDate,
    timezone,
    createdAt,
    updatedAt,
    finalEventEndAt,
    expiresAt,
    lifecycleVersion,
    onboarding,
  } = w;
  return {
    id: String(w._id),
    title,
    bride,
    groom,
    city,
    primaryDate,
    timezone,
    createdAt,
    updatedAt,
    finalEventEndAt,
    expiresAt,
    lifecycleVersion,
    onboarding,
    myRole: role,
    phase: Date.now() > finalEventEndAt.getTime() ? "POST_WEDDING" : "ACTIVE",
    media: {
      usedBytes: w.mediaUsedBytes,
      reservedBytes: w.mediaReservedBytes,
      limitBytes: w.mediaLimitBytes,
      availableBytes:
        w.mediaLimitBytes - w.mediaUsedBytes - w.mediaReservedBytes,
    },
  };
}

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

// A shared write serializes admissions across accounts only when a cap is configured.
async function checkCapacity(session: mongoose.ClientSession) {
  const configured = process.env.MAX_ACTIVE_WEDDINGS;
  if (!configured) return;
  const limit = Number(configured);
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new WeddingError(503, "INVALID_CAPACITY");
  await mongoose.connection
    .collection("weddingAdmission")
    .updateOne(
      { _id: new mongoose.Types.ObjectId("000000000000000000000001") },
      { $inc: { revision: 1 } },
      { upsert: true, session },
    );
  const count = await Wedding.countDocuments({
    status: "ACTIVE",
    expiresAt: { $gt: new Date() },
  }).session(session);
  if (count >= limit) throw new WeddingError(429, "CAPACITY_REACHED");
}

export async function createWedding(
  actor: { id: string; version: number },
  input: WeddingInput,
  key: string,
) {
  await connect();
  await Promise.all([Membership.init(), Wedding.init()]);
  const creationKey = digest(key);
  const creationDigest = digest(JSON.stringify(input));
  return mongoose.connection.transaction(async (session) => {
    // Serialize concurrent submissions by the same account and recheck login at write time.
    const user = await User.findOneAndUpdate(
      {
        _id: actor.id,
        status: "ACTIVE",
        verifiedAt: { $ne: null },
        sessionVersion: actor.version,
      },
      { $inc: { writeFence: 1 } },
      { session },
    );
    if (!user) throw new WeddingError(401, "UNAUTHENTICATED");
    const existing = await Membership.findOne({ userId: user._id }).session(
      session,
    );
    if (existing) {
      const wedding = await Wedding.findOne({
        _id: existing.weddingId,
        createdBy: user._id,
        creationKey,
        status: "ACTIVE",
        expiresAt: { $gt: new Date() },
      })
        .session(session)
        .lean();
      if (!wedding) throw new WeddingError(409, "ACTIVE_MEMBERSHIP_EXISTS");
      if (wedding.creationDigest !== creationDigest)
        throw new WeddingError(409, "IDEMPOTENCY_CONFLICT");
      return publicWedding({ wedding, role: existing.role });
    }
    const { title, bride, groom, city, primaryDate } = input;
    if (primaryDate < today()) throw new WeddingError(422, "PAST_DATE");
    await checkCapacity(session);
    const wedding = await new Wedding({
      title,
      bride,
      groom,
      city,
      primaryDate,
      ...weddingDates(primaryDate),
      createdBy: user._id,
      creationKey,
      creationDigest,
    }).save({ session });
    await new Membership({
      userId: user._id,
      weddingId: wedding._id,
      role: "ADMIN",
      adminSlot: 1,
    }).save({ session });
    return publicWedding({ wedding: wedding.toObject(), role: "ADMIN" });
  });
}
