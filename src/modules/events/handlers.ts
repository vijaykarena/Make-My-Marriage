import { createHmac } from "node:crypto";
import { z } from "zod";
import { WeddingEvent } from "@/models/event";
import { Task } from "@/models/task";
import { Expense } from "@/models/expense";
import { summary } from "../guests/queries";
import {
  checkId,
  readInput,
  weddingRequest,
  WeddingPage,
} from "../wedding/http";
import { requireMember } from "../wedding/guards";
import { WeddingError } from "../wedding/service";
import { instant, types, statuses, mutations, type Mutation } from "./schema";
import { ceremony, getEvent, mutate, preview } from "./service";

type Context = { params: Promise<{ weddingId: string; eventId?: string }> };
// The text fields allow 5,028 characters. JSON escapes can use six bytes each.
const eventDetailsLimit = 32 * 1024;

function write(action: Mutation["action"]) {
  return (req: Request, context: Context) =>
    weddingRequest(
      async (actor) => {
        const params = await context.params;
        const weddingId = checkId(params.weddingId);
        const id = action === "create" ? "" : checkId(params.eventId);
        if (req.headers.get("X-Expected-Account-Id") !== actor.id)
          throw new WeddingError(409, "ACCOUNT_CHANGED");
        const { body, key } = await readInput(
          req,
          action === "create" || action === "delete",
          action === "create" || action === "edit"
            ? eventDetailsLimit
            : undefined,
        );
        const parsed = mutations[action].safeParse(body);
        if (!parsed.success) throw new WeddingError(422, "INVALID_INPUT");
        return mutate(
          actor,
          weddingId,
          id,
          { action, body: parsed.data } as Mutation,
          key,
        );
      },
      action === "create" ? 201 : 200,
    );
}
export const createEvent = write("create");
export const editEvent = write("edit");
export const cancelEvent = write("cancel");
export const deleteEvent = write("delete");

async function ids(context: Context) {
  const params = await context.params;
  return [checkId(params.weddingId), checkId(params.eventId)] as const;
}
export function deletionPreview(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const { body } = await readInput(req, false);
    if (!z.strictObject({}).safeParse(body).success)
      throw new WeddingError(422, "INVALID_INPUT");
    return preview(actor, ...(await ids(context)));
  });
}
async function readEvent(
  context: Context,
  actor: Parameters<typeof requireMember>[0],
) {
  const [weddingId, id] = await ids(context);
  await requireMember(actor, weddingId);
  return getEvent(weddingId, id);
}
export function eventDetails(req: Request, context: Context) {
  return weddingRequest(async (actor) =>
    ceremony(await readEvent(context, actor), Date.now()),
  );
}
export function relationships(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const row = await readEvent(context, actor);
    const eventId = String(row._id);
    const { perEvent } = await summary(
      String(row.weddingId),
      [{ id: eventId, name: row.name, localDate: row.localDate }],
      undefined,
      eventId,
    );
    return {
      albumId: String(row.albumId),
      tasks: await Task.countDocuments({
        weddingId: row.weddingId,
        eventId: row._id,
      }),
      guestUnits: perEvent[0].invitedUnits,
      expenses: await Expense.countDocuments({
        weddingId: row.weddingId,
        eventId: row._id,
      }),
      vendors: 0,
      attendance: perEvent[0],
    };
  });
}
const filters = z.strictObject({
  status: z.enum(statuses).optional(),
  type: z.enum(Object.keys(types)).optional(),
  q: z.string().trim().max(160).optional(),
  from: instant.optional(),
  to: instant.optional(),
  sort: z.enum(["startAsc", "startDesc"]).default("startAsc"),
  limit: z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .transform(Number)
    .pipe(z.number().max(100))
    .default(25),
  cursor: z.string().optional(),
});
export function listEvents(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = checkId((await context.params).weddingId);
    await requireMember(actor, weddingId);
    const params = new URL(req.url).searchParams;
    const parsed = filters.safeParse(Object.fromEntries(params));
    if (!parsed.success || new Set(params.keys()).size !== params.size)
      throw new WeddingError(422, "INVALID_INPUT");
    const { cursor, limit, status, type, from, to, q, sort } = parsed.data;
    if (from && to && Date.parse(from) >= Date.parse(to))
      throw new WeddingError(422, "INVALID_INPUT");
    const now = new Date();
    const states = {
      UPCOMING: { startAt: { $gt: now } },
      ONGOING: { startAt: { $lte: now }, effectiveEndAt: { $gt: now } },
      COMPLETED: { effectiveEndAt: { $lte: now } },
      CANCELLED: {},
    };
    const direction = sort === "startAsc" ? 1 : -1;
    const op = direction === 1 ? "$gt" : "$lt";
    const scope = JSON.stringify([weddingId, status, type, from, to, q, sort]);
    function sign(value: string) {
      return (
        value +
        "." +
        createHmac("sha256", process.env.AUTH_SECRET!)
          .update(scope + ":" + value)
          .digest("base64url")
      );
    }
    const conditions: object[] = [{ weddingId }];
    if (type) conditions.push({ type });
    if (status)
      conditions.push({
        cancelledAt: status === "CANCELLED" ? { $ne: null } : null,
        ...states[status],
      });
    if (q)
      conditions.push({
        name: {
          $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
          $options: "i",
        },
      });
    if (from) conditions.push({ startAt: { $gte: new Date(from) } });
    if (to) conditions.push({ startAt: { $lt: new Date(to) } });
    if (cursor !== undefined) {
      const [timestamp, id] = cursor.split(".");
      if (
        !/^-?\d+$/.test(timestamp) ||
        !id ||
        sign(timestamp + "." + id) !== cursor
      )
        throw new WeddingError(400, "INVALID_CURSOR");
      const startAt = new Date(Number(timestamp));
      conditions.push({
        $or: [{ startAt: { [op]: startAt } }, { startAt, _id: { [op]: id } }],
      });
    }
    const rows = await WeddingEvent.find({ $and: conditions })
      .sort({ startAt: direction, _id: direction })
      .limit(limit + 1)
      .lean();
    const hasMore = rows.length > limit;
    const last = rows[limit - 1];
    return new WeddingPage(
      rows.slice(0, limit).map((row) => ceremony(row, now.getTime())),
      {
        limit,
        hasMore,
        nextCursor: hasMore
          ? sign(last.startAt.getTime() + "." + last._id)
          : null,
      },
    );
  });
}
