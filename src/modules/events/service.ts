import { createHash } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { connect } from "@/lib/db";
import {
  Album,
  EventReceipt,
  WeddingEvent,
  type EventRecord,
} from "@/models/event";
import { Task } from "@/models/task";
import { Expense } from "@/models/expense";
import { Guest, GuestInvitation } from "@/models/guest";
import { detachEvent } from "../guests/service";
import { Wedding } from "@/models/wedding";
import { lockMember, requireMember, type Actor } from "../wedding/guards";
import { WeddingError } from "../wedding/service";
import { WeddingAccepted } from "../wedding/http";
import { timezone, weddingDates } from "../wedding/utils";
import {
  eventInput,
  eventStatus,
  effectiveEnd,
  type Ceremony,
  type Mutation,
} from "./schema";

function input(row: EventRecord) {
  const {
    type,
    name,
    localDate,
    timezone,
    startAt,
    endAt,
    venueName,
    address,
    mapsUrl,
    dressCode,
    description,
  } = row;
  return {
    type,
    name,
    localDate,
    timezone,
    startAt: startAt.toISOString(),
    endAt: endAt?.toISOString(),
    venueName,
    address,
    mapsUrl,
    dressCode,
    description,
  };
}
export function ceremony(
  row: EventRecord & { _id: mongoose.Types.ObjectId },
  now: number,
): Ceremony {
  return {
    ...input(row),
    type: row.type as Ceremony["type"],
    timezone,
    id: String(row._id),
    albumId: String(row.albumId),
    revision: row.revision,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    effectiveEndAt: row.effectiveEndAt.toISOString(),
    status: eventStatus(row, now),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
export async function schedule(weddingId: string) {
  const rows = await WeddingEvent.find({ weddingId })
    .sort({ startAt: 1, _id: 1 })
    .lean();
  const now = Date.now();
  return rows.map((row) => ceremony(row, now));
}
export async function getEvent(
  weddingId: string,
  eventId: string,
  session?: ClientSession,
) {
  const row = await WeddingEvent.findOne({ weddingId, _id: eventId }).session(
    session ?? null,
  );
  if (!row) throw new WeddingError(404, "NOT_FOUND");
  return row;
}
async function dates(
  weddingId: string,
  primaryDate: string,
  session: ClientSession,
  exclude?: string,
) {
  const last = await WeddingEvent.findOne({
    weddingId,
    cancelledAt: null,
    ...(exclude ? { _id: { $ne: exclude } } : {}),
  })
    .sort({ effectiveEndAt: -1 })
    .session(session);
  const finalEventEndAt =
    last?.effectiveEndAt ?? weddingDates(primaryDate).finalEventEndAt;
  return {
    finalEventEndAt,
    expiresAt: new Date(finalEventEndAt.getTime() + 7 * 86400000),
  };
}
export async function preview(
  actor: Actor,
  weddingId: string,
  eventId: string,
) {
  await requireMember(actor, weddingId);
  return mongoose.connection.transaction(async (session) => {
    const wedding = await Wedding.findOne({
      _id: weddingId,
      status: "ACTIVE",
      expiresAt: { $gt: new Date() },
    }).session(session);
    if (!wedding) throw new WeddingError(410, "WORKSPACE_UNAVAILABLE");
    const row = await getEvent(weddingId, eventId, session);
    const { expiresAt } = await dates(
      weddingId,
      wedding.primaryDate,
      session,
      eventId,
    );
    return {
      revision: row.revision,
      lifecycleVersion: wedding.lifecycleVersion,
      newExpiresAt: expiresAt,
      wouldExpireNow: expiresAt.getTime() <= Date.now(),
      affectedCounts: {
        tasks: await Task.countDocuments({ weddingId, eventId }).session(
          session,
        ),
        guestUnits: await Guest.countDocuments({
          weddingId,
          eventIds: eventId,
        }).session(session),
        expenses: await Expense.countDocuments({ weddingId, eventId }).session(
          session,
        ),
        vendors: 0,
        photos: 0,
        albums: 1,
      },
      albumChoices: ["KEEP_AS_CUSTOM", "DELETE"],
    };
  });
}

function hash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
const deleted = { deleted: true, albumCleanupQueued: false };
export async function mutate(
  actor: Actor,
  weddingId: string,
  eventId: string,
  request: Mutation,
  key: string,
) {
  await connect();
  await Promise.all([WeddingEvent.init(), Album.init(), EventReceipt.init()]);
  const { action, body } = request;
  const scope = key ? hash([actor.id, weddingId, eventId, action, key]) : null;
  return mongoose.connection.transaction(async (session) => {
    const { wedding } = await lockMember(actor, weddingId, session);
    const receipt =
      scope && (await EventReceipt.findById(scope).session(session));
    if (receipt) {
      if (receipt.digest !== hash(body))
        throw new WeddingError(409, "IDEMPOTENCY_CONFLICT");
      if (action === "delete") return deleted;
      return ceremony(
        await getEvent(weddingId, String(receipt.eventId), session),
        Date.now(),
      );
    }
    if (body.expectedLifecycleVersion !== wedding.lifecycleVersion)
      throw new WeddingError(409, "STALE_LIFECYCLE");
    const row =
      action === "create"
        ? new WeddingEvent({
            weddingId,
            createdBy: actor.id,
            albumId: new mongoose.Types.ObjectId(),
          })
        : await getEvent(weddingId, eventId, session);
    if ("expectedRevision" in body && row.revision !== body.expectedRevision)
      throw new WeddingError(409, "STALE_REVISION");
    if (action !== "delete" && row.cancelledAt)
      throw new WeddingError(409, "ALREADY_CANCELLED");
    const album = {
      _id: row.albumId,
      weddingId,
      eventId: row._id,
      kind: "EVENT" as const,
    };
    if (request.action === "delete") {
      await detachEvent(weddingId, eventId, actor.id, session);
      await Task.updateMany(
        { weddingId, eventId },
        {
          $unset: { eventId: 1 },
          $inc: { revision: 1 },
          $set: { updatedBy: actor.id },
        },
        { session },
      );
      await Expense.updateMany(
        { weddingId, eventId },
        {
          $unset: { eventId: 1 },
          $inc: { revision: 1 },
          $set: { updatedBy: actor.id },
        },
        { session },
      );
      await row.deleteOne({ session });
      if (request.body.albumAction === "DELETE")
        await Album.deleteOne(album, { session });
      else
        await Album.updateOne(
          album,
          {
            $set: { kind: "CUSTOM" },
            $unset: { eventId: 1 },
            $inc: { revision: 1 },
          },
          { session },
        );
    } else {
      row.updatedBy = new mongoose.Types.ObjectId(actor.id);
      if (action !== "create") row.revision++;
      if (action === "cancel") {
        await detachEvent(weddingId, eventId, actor.id, session);
        row.cancelledAt = new Date();
      } else {
        const parsed = eventInput.safeParse({
          ...(!row.isNew ? input(row) : {}),
          ...body,
        });
        if (!parsed.success) throw new WeddingError(422, "INVALID_INPUT");
        const data = parsed.data;
        row.set({ ...data, timezone, effectiveEndAt: effectiveEnd(data) });
        if (row.isNew)
          await Album.create(
            [{ ...album, name: data.name, createdBy: actor.id }],
            { session },
          );
      }
      await row.save({ session });
      if (action === "edit")
        await GuestInvitation.updateMany(
          { weddingId, invitedEventIds: row._id },
          { $inc: { invitationRevision: 1 } },
          { session },
        );
    }
    const updated = await dates(weddingId, wedding.primaryDate, session);
    const immediate = updated.expiresAt.getTime() <= Date.now();
    if (immediate && !body.confirmImmediateExpiry)
      throw new WeddingError(422, "CONFIRM_IMMEDIATE_EXPIRY", {
        newExpiresAt: updated.expiresAt,
      });
    wedding.set({
      ...updated,
      status: immediate ? "DELETING" : "ACTIVE",
      lifecycleVersion: wedding.lifecycleVersion + 1,
    });
    await wedding.save({ session });
    if (scope)
      await EventReceipt.create(
        [
          {
            _id: scope,
            weddingId,
            eventId: row._id,
            digest: hash(body),
            expiresAt: new Date(Date.now() + 86400000),
          },
        ],
        { session },
      );
    if (immediate) return new WeddingAccepted(weddingId);
    return action === "delete" ? deleted : ceremony(row, Date.now());
  });
}
