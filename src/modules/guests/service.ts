import { createHash } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { connect } from "@/lib/db";
import {
  Guest,
  GuestInvitation,
  GuestReceipt,
  type GuestRecord,
  type GuestInvitationRecord,
} from "@/models/guest";
import { WeddingEvent } from "@/models/event";
import { lockMember, type Actor } from "../wedding/guards";
import { WeddingError } from "../wedding/service";
import {
  contactKeys,
  normalize,
  mergedInput,
  type GuestInput,
  type DuplicateHint,
} from "./schema";

type Row = GuestRecord & { _id: mongoose.Types.ObjectId };
export function view(row: Row, invitation: GuestInvitationRecord) {
  const {
    kind,
    name,
    contactName,
    email,
    phone,
    category,
    notes,
    side,
    invitedCount,
    revision,
  } = row;
  return {
    id: String(row._id),
    kind,
    name,
    contactName,
    email,
    phone,
    category,
    notes,
    side,
    invitedCount,
    revision,
    eventIds: row.eventIds.map(String),
    invitationId: String(row.invitationId),
    rsvpState: invitation.rsvpState,
    emailState: invitation.emailState,
    linkRevoked: !!invitation.revokedAt,
    tokenVersion: invitation.tokenVersion ?? 0,
    invitationRevision: invitation.invitationRevision,
    rsvpDeadlineAt: invitation.rsvpDeadlineAt?.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
export type GuestView = ReturnType<typeof view>;
export async function getGuest(
  weddingId: string,
  id: string,
  session?: ClientSession,
) {
  const row = await Guest.findOne({ weddingId, _id: id }).session(
    session ?? null,
  );
  if (!row) throw new WeddingError(404, "NOT_FOUND");
  const invitation = await GuestInvitation.findOne({
    weddingId,
    guestId: id,
    _id: row.invitationId,
  }).session(session ?? null);
  if (!invitation) throw new WeddingError(404, "NOT_FOUND");
  return { row, invitation };
}
type Contact = Pick<GuestInput, "name" | "email" | "phone">;
export function matchContact(input: Contact, other: Contact) {
  const a = contactKeys(input);
  const b = contactKeys(other);
  const matchedFields = [];
  if (a.nameNormalized === b.nameNormalized) matchedFields.push("name");
  if (a.emailNormalized && a.emailNormalized === b.emailNormalized)
    matchedFields.push("email");
  if (a.phoneNormalized && a.phoneNormalized === b.phoneNormalized)
    matchedFields.push("phone");
  return matchedFields;
}
export async function duplicates(
  weddingId: string,
  input: Contact,
  excludeId?: string,
  session?: ClientSession,
): Promise<DuplicateHint[]> {
  const keys = contactKeys(input);
  const conditions: object[] = [{ nameNormalized: keys.nameNormalized }];
  if (keys.emailNormalized)
    conditions.push({ emailNormalized: keys.emailNormalized });
  if (keys.phoneNormalized)
    conditions.push({ phoneNormalized: keys.phoneNormalized });
  const rows = await Guest.find({
    weddingId,
    $or: conditions,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  })
    .select("name email phone")
    .limit(10)
    .session(session ?? null);
  return rows.map((row) => ({
    guestId: String(row._id),
    name: row.name,
    matchedFields: matchContact(input, row),
  }));
}
export async function activeEvents(weddingId: string, session?: ClientSession) {
  const rows = await WeddingEvent.find({ weddingId, cancelledAt: null })
    .select("name localDate")
    .sort({ startAt: 1 })
    .session(session ?? null)
    .lean();
  return rows.map((row) => ({
    id: String(row._id),
    name: row.name,
    localDate: row.localDate,
  }));
}
function fields(input: GuestInput) {
  return {
    ...input,
    ...contactKeys(input),
    categoryNormalized: input.category ? normalize(input.category) : undefined,
  };
}
function hash(input: unknown) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}
type Change =
  | { action: "create"; body: GuestInput; checkDuplicate?: boolean }
  | { action: "edit"; body: Partial<GuestInput> & { expectedRevision: number } }
  | { action: "delete"; body: { expectedRevision: number } };
export async function changeGuest(
  actor: Actor,
  weddingId: string,
  id: string,
  change: Change,
  key: string,
) {
  await connect();
  await Promise.all([
    Guest.init(),
    GuestInvitation.init(),
    GuestReceipt.init(),
  ]);
  const scope = key
    ? hash([actor.id, weddingId, id, change.action, key])
    : null;
  const digest = hash(change);
  return mongoose.connection.transaction(async (session) => {
    const { user } = await lockMember(actor, weddingId, session);
    const saved =
      scope && (await GuestReceipt.findById(scope).session(session));
    if (saved) {
      if (saved.digest !== digest)
        throw new WeddingError(409, "IDEMPOTENCY_CONFLICT");
      if (change.action === "delete") return { id };
      const { row, invitation } = await getGuest(
        weddingId,
        String(saved.guestId),
        session,
      );
      return {
        id: String(row._id),
        guest: view(row, invitation),
        duplicateCandidates: await duplicates(
          weddingId,
          row,
          String(row._id),
          session,
        ),
      };
    }
    let result;
    if (change.action === "create") {
      const input = change.body;
      const duplicateCandidates = await duplicates(
        weddingId,
        input,
        undefined,
        session,
      );
      if (change.checkDuplicate && duplicateCandidates.length)
        throw new WeddingError(409, "DUPLICATE_REVIEW");
      const row = new Guest({
        ...fields(input),
        weddingId,
        createdBy: user._id,
        updatedBy: user._id,
      });
      const invitation = new GuestInvitation({
        weddingId,
        guestId: row._id,
        issuedBy: user._id,
        invitedEventIds: input.eventIds,
        invitedCountSnapshot: input.invitedCount,
      });
      row.invitationId = invitation._id;
      await checkEvents(weddingId, input.eventIds, session);
      await row.save({ session });
      await invitation.save({ session });
      result = {
        id: String(row._id),
        guest: view(row, invitation),
        duplicateCandidates,
      };
    } else {
      const { row, invitation } = await getGuest(weddingId, id, session);
      if (row.revision !== change.body.expectedRevision)
        throw new WeddingError(409, "STALE_REVISION");
      if (change.action === "delete") {
        await invitation.deleteOne({ session });
        await row.deleteOne({ session });
        result = { id };
      } else {
        const previous = view(row, invitation);
        const parsed = mergedInput.safeParse({ ...previous, ...change.body });
        if (!parsed.success) throw new WeddingError(422, "INVALID_INPUT");
        const data = parsed.data;
        if (!data.eventIds.length && previous.eventIds.length)
          throw new WeddingError(422, "INVALID_EVENT");
        await checkEvents(weddingId, data.eventIds, session);
        if (
          invitation.responses.some(
            (answer) =>
              !answer.inactiveAt &&
              data.eventIds.includes(String(answer.eventId)) &&
              answer.attendeeCount > data.invitedCount,
          )
        )
          throw new WeddingError(409, "RSVP_COUNT_CONFLICT");
        row.set({
          ...fields(data),
          updatedBy: user._id,
          revision: row.revision + 1,
        });
        if (previous.email?.toLowerCase() !== data.email?.toLowerCase()) {
          invitation.emailVersion++;
          invitation.emailState = "NOT_SENT";
          invitation.lastEmailAt = undefined;
        }
        for (const answer of invitation.responses) {
          if (
            !answer.inactiveAt &&
            !data.eventIds.includes(String(answer.eventId))
          )
            answer.inactiveAt = new Date();
        }
        if (
          data.invitedCount !== previous.invitedCount ||
          data.eventIds.join(",") !== previous.eventIds.join(",") ||
          data.name !== previous.name
        ) {
          invitation.set({
            invitedCountSnapshot: data.invitedCount,
            invitedEventIds: data.eventIds,
            invitationRevision: invitation.invitationRevision + 1,
          });
        }
        await row.save({ session });
        await invitation.save({ session });
        result = { id, guest: view(row, invitation) };
      }
    }
    if (scope)
      await GuestReceipt.create(
        [
          {
            _id: scope,
            digest,
            weddingId,
            guestId: result.id,
            expiresAt: new Date(Date.now() + 86400000),
          },
        ],
        { session },
      );
    return result;
  });
}
async function checkEvents(
  weddingId: string,
  eventIds: string[],
  session: ClientSession,
) {
  const count = await WeddingEvent.countDocuments({
    weddingId,
    _id: { $in: eventIds },
    cancelledAt: null,
  }).session(session);
  if (count !== eventIds.length) throw new WeddingError(422, "INVALID_EVENT");
}
export async function detachEvent(
  weddingId: string,
  eventId: string,
  actorId: string,
  session: ClientSession,
) {
  const rows = await Guest.find({ weddingId, eventIds: eventId })
    .select("invitationId")
    .session(session);
  if (!rows.length) return;
  await Guest.updateMany(
    { weddingId, eventIds: eventId },
    {
      $pull: { eventIds: eventId },
      $inc: { revision: 1 },
      $set: { updatedBy: actorId },
    },
    { session },
  );
  await GuestInvitation.updateMany(
    { weddingId, _id: { $in: rows.map((row) => row.invitationId) } },
    { $pull: { invitedEventIds: eventId }, $inc: { invitationRevision: 1 } },
    { session },
  );
  await GuestInvitation.updateMany(
    { weddingId, "responses.eventId": eventId },
    { $set: { "responses.$[answer].inactiveAt": new Date() } },
    {
      session,
      arrayFilters: [
        {
          "answer.eventId": new mongoose.Types.ObjectId(eventId),
          "answer.inactiveAt": null,
        },
      ],
    },
  );
}
