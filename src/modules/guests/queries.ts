import { createHmac } from "node:crypto";
import type { z } from "zod";
import { Guest, GuestInvitation } from "@/models/guest";
import { WeddingError } from "../wedding/service";
import { activeEvents, view } from "./service";
import {
  categories,
  filters,
  normalize,
  normalizePhone,
  sides,
} from "./schema";

type Filters = z.infer<typeof filters>;
export function parseFilters(params: URLSearchParams, exporting = false) {
  const parsed = filters.safeParse(Object.fromEntries(params));
  if (
    !parsed.success ||
    params.size !== new Set(params.keys()).size ||
    (exporting && (params.has("limit") || params.has("cursor")))
  )
    throw new WeddingError(422, "INVALID_INPUT");
  return parsed.data;
}
async function conditions(weddingId: string, filter: Filters) {
  const { q, kind, side, category, eventId, rsvpState, emailState, revoked } =
    filter;
  const match: object[] = [{ weddingId }];
  if (kind) match.push({ kind });
  if (side) match.push({ side });
  if (category) match.push({ categoryNormalized: normalize(category) });
  if (eventId) match.push({ eventIds: eventId });
  if (q) {
    const pattern = normalize(q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const fields = ["nameNormalized", "emailNormalized", "contactName"];
    const search: object[] = fields.map((field) => ({
      [field]: { $regex: pattern, $options: "i" },
    }));
    const digits = normalizePhone(q);
    if (digits) search.push({ phoneNormalized: { $regex: digits } });
    match.push({ $or: search });
  }
  if (rsvpState || emailState || revoked) {
    const ids = await GuestInvitation.distinct("guestId", {
      weddingId,
      ...(rsvpState && { rsvpState }),
      ...(emailState && { emailState }),
      ...(revoked && { revokedAt: revoked === "true" ? { $ne: null } : null }),
    });
    match.push({ _id: { $in: ids } });
  }
  return match;
}
export async function list(
  weddingId: string,
  filter: Filters,
  exporting = false,
) {
  const { limit, cursor, sort } = filter;
  const match = await conditions(weddingId, filter);
  const scope = JSON.stringify([weddingId, { ...filter, cursor: undefined }]);
  function sign(id: string) {
    return (
      id +
      "." +
      createHmac("sha256", process.env.AUTH_SECRET!)
        .update(scope + ":" + id)
        .digest("base64url")
    );
  }
  const byName = sort === "nameAsc";
  if (cursor !== undefined) {
    const id = cursor.slice(0, 24);
    if (!/^[a-f0-9]{24}$/.test(id) || sign(id) !== cursor)
      throw new WeddingError(400, "INVALID_CURSOR");
    if (byName) {
      const last = await Guest.findOne({ weddingId, _id: id })
        .select("nameNormalized")
        .lean();
      if (!last) throw new WeddingError(400, "INVALID_CURSOR");
      match.push({
        $or: [
          { nameNormalized: { $gt: last.nameNormalized } },
          { nameNormalized: last.nameNormalized, _id: { $gt: id } },
        ],
      });
    } else match.push({ _id: { $lt: id } });
  }
  const rows = await Guest.find({ $and: match })
    .sort(byName ? { nameNormalized: 1, _id: 1 } : { _id: -1 })
    .limit(exporting ? 3001 : limit + 1)
    .lean();
  if (exporting && rows.length > 3000)
    throw new WeddingError(413, "EXPORT_TOO_LARGE");
  const hasMore = !exporting && rows.length > limit;
  const selected = exporting ? rows : rows.slice(0, limit);
  const invitations = await GuestInvitation.find({
    weddingId,
    guestId: { $in: selected.map((row) => row._id) },
  }).lean();
  const byId = new Map(invitations.map((item) => [String(item.guestId), item]));
  const pairs = selected.map((row) => {
    const invitation = byId.get(String(row._id));
    if (!invitation) throw new WeddingError(409, "GUEST_CHANGED");
    return { guest: row, invitation };
  });
  const data = pairs.map(({ guest, invitation }) => view(guest, invitation));
  return {
    data,
    pairs,
    page: {
      limit,
      hasMore,
      nextCursor: hasMore ? sign(data[limit - 1].id) : null,
    },
  };
}
export async function categoryOptions(weddingId: string) {
  const labels = await Guest.distinct("category", {
    weddingId,
    category: { $type: "string" },
  });
  const names = new Map<string, string>();
  for (const name of [...categories, ...labels])
    if (!names.has(normalize(name))) names.set(normalize(name), name);
  return [...names.values()].sort();
}
function count(rows: { invitedCount: number }[]) {
  return {
    invitationUnits: rows.length,
    invitedMembers: rows.reduce((sum, row) => sum + row.invitedCount, 0),
  };
}
export async function overview(weddingId: string) {
  const rows = await Guest.find({ weddingId }).select("invitedCount").lean();
  const submittedUnits = await GuestInvitation.countDocuments({
    weddingId,
    rsvpState: "SUBMITTED",
  });
  return { ...count(rows), submittedUnits };
}
export async function summary(
  weddingId: string,
  events: Awaited<ReturnType<typeof activeEvents>>,
  side?: Filters["side"],
  eventId?: string,
) {
  const rows = await Guest.find({
    weddingId,
    ...(side && { side }),
    ...(eventId && { eventIds: eventId }),
  })
    .select("eventIds invitedCount side kind")
    .lean();
  const invitations = await GuestInvitation.find({
    weddingId,
    guestId: { $in: rows.map((row) => row._id) },
  })
    .select("guestId rsvpState responses")
    .lean();
  const byId = new Map(invitations.map((item) => [String(item.guestId), item]));
  const submittedUnits = invitations.filter(
    (item) => item.rsvpState === "SUBMITTED",
  ).length;
  const bySide = sides.map((side) => ({
    side,
    ...count(rows.filter((row) => row.side === side)),
  }));
  const perEvent = events
    .filter((event) => !eventId || event.id === eventId)
    .map((event) => {
      const invited = rows.filter((row) =>
        row.eventIds.some((id) => String(id) === event.id),
      );
      const attendance = {
        eventId: event.id,
        invitedUnits: invited.length,
        invitedMembers: 0,
        attendingMembers: 0,
        attendingUnits: 0,
        declinedUnits: 0,
        pendingUnits: 0,
        unansweredMemberCapacity: 0,
      };
      for (const row of invited) {
        attendance.invitedMembers += row.invitedCount;
        const answer = byId
          .get(String(row._id))
          ?.responses.find(
            (item) => String(item.eventId) === event.id && !item.inactiveAt,
          );
        if (!answer) {
          attendance.pendingUnits++;
          attendance.unansweredMemberCapacity += row.invitedCount;
        } else if (answer.decision === "DECLINED") attendance.declinedUnits++;
        else {
          attendance.attendingUnits++;
          attendance.attendingMembers += answer.attendeeCount;
        }
      }
      return attendance;
    });
  return {
    ...count(rows),
    families: rows.filter((row) => row.kind === "FAMILY").length,
    individuals: rows.filter((row) => row.kind === "INDIVIDUAL").length,
    bySide,
    submittedUnits,
    pendingUnits: rows.length - submittedUnits,
    perEvent,
  };
}
export async function guestPage(
  weddingId: string,
  query: Record<string, string | string[] | undefined>,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (typeof value === "string" && key in filters.shape && key !== "limit")
      params.set(key, value);
  if (!filters.safeParse(Object.fromEntries(params)).success)
    for (const key of Object.keys(filters.shape)) params.delete(key);
  const filter = parseFilters(params);
  const [events, categories, result] = await Promise.all([
    activeEvents(weddingId),
    categoryOptions(weddingId),
    list(weddingId, filter).catch((error) => {
      if (
        !(error instanceof WeddingError) ||
        error.message !== "INVALID_CURSOR"
      )
        throw error;
      params.delete("cursor");
      return list(weddingId, parseFilters(params));
    }),
  ]);
  return {
    events,
    categories,
    guests: result.data,
    nextCursor: result.page.nextCursor,
    query: params.toString(),
    summary: await summary(weddingId, events),
  };
}
export type GuestPage = Awaited<ReturnType<typeof guestPage>>;
