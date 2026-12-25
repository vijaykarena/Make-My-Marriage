import { createHmac } from "node:crypto";
import { z } from "zod";
import { Task } from "@/models/task";
import { limited } from "@/modules/auth/db";
import {
  checkId,
  readInput,
  weddingRequest,
  WeddingPage,
} from "../wedding/http";
import { requireMember, type Actor } from "../wedding/guards";
import { WeddingError } from "../wedding/service";
import { checklist } from "./checklist";
import {
  actions,
  taskId,
  statuses,
  priorities,
  type TaskAction,
  type TaskView,
} from "./schema";
import { changeTask, getTask, taskView } from "./service";

type Context = {
  params: Promise<{ weddingId: string; taskId?: string; subtaskId?: string }>;
};
function write(action: TaskAction["action"]) {
  return (req: Request, context: Context) =>
    weddingRequest(
      async (actor) => {
        const params = await context.params;
        const weddingId = checkId(params.weddingId);
        const id =
          action === "create" || action === "import"
            ? ""
            : checkId(params.taskId);
        const subtaskId =
          action === "editSubtask" || action === "removeSubtask"
            ? checkId(params.subtaskId)
            : "";
        if (req.headers.get("X-Expected-Account-Id") !== actor.id)
          throw new WeddingError(409, "ACCOUNT_CHANGED");
        const needsKey =
          action === "create" || action === "import" || action === "addSubtask";
        // JSON escapes can take six bytes per character across 50 subtasks.
        const maxBytes =
          action === "create"
            ? 64 * 1024
            : action === "edit"
              ? 16 * 1024
              : undefined;
        const { body, key } = await readInput(req, needsKey, maxBytes);
        const parsed = actions[action].safeParse(body);
        if (!parsed.success) throw new WeddingError(422, "INVALID_INPUT");
        if (action === "claim" && (await limited("task-claim", actor.id, 90)))
          throw new WeddingError(429, "RATE_LIMITED");
        return changeTask(
          actor,
          weddingId,
          id,
          { action, body: parsed.data } as TaskAction,
          needsKey ? key : "",
          subtaskId,
        );
      },
      action === "create" ? 201 : action === "delete" ? 204 : 200,
    );
}
export const createTask = write("create");
export const editTask = write("edit");
export const deleteTask = write("delete");
export const claim = write("claim");
export const release = write("release");
export const complete = write("complete");
export const reopen = write("reopen");
export const addSubtask = write("addSubtask");
export const editSubtask = write("editSubtask");
export const removeSubtask = write("removeSubtask");
export const importTasks = write("import");

async function workspace(actor: Actor, context: Context) {
  const weddingId = checkId((await context.params).weddingId);
  await requireMember(actor, weddingId);
  return weddingId;
}
export function templates(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    await workspace(actor, context);
    return [checklist];
  });
}
export function taskDetails(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    return taskView(
      await getTask(weddingId, checkId((await context.params).taskId)),
    );
  });
}

const filters = z.strictObject({
  q: z.string().trim().max(160).optional(),
  status: z.enum(statuses).optional(),
  priority: z.enum(priorities).optional(),
  eventId: taskId.optional(),
  mine: z.enum(["true", "false"]).optional(),
  overdue: z.enum(["true", "false"]).optional(),
  sort: z.enum(["dueAsc", "createdDesc"]).default("dueAsc"),
  limit: z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .transform(Number)
    .pipe(z.number().max(100))
    .default(25),
  cursor: z.string().optional(),
});
async function query(
  req: Request,
  context: Context,
  actor: Actor,
  exporting = false,
) {
  const weddingId = await workspace(actor, context);
  const params = new URL(req.url).searchParams;
  const parsed = filters.safeParse(Object.fromEntries(params));
  if (
    !parsed.success ||
    new Set(params.keys()).size !== params.size ||
    (exporting && (params.has("limit") || params.has("cursor")))
  )
    throw new WeddingError(422, "INVALID_INPUT");
  const { q, status, priority, eventId, mine, overdue, sort, limit, cursor } =
    parsed.data;
  const conditions: object[] = [{ weddingId }];
  if (status) conditions.push({ status });
  if (priority) conditions.push({ priority });
  if (eventId) conditions.push({ eventId });
  if (mine === "true") conditions.push({ claimedBy: actor.id });
  const now = new Date();
  const late = { dueAt: { $lt: now }, status: { $ne: "COMPLETED" } };
  if (overdue) conditions.push(overdue === "true" ? late : { $nor: [late] });
  if (q)
    conditions.push({
      title: {
        $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        $options: "i",
      },
    });
  const field = sort === "dueAsc" ? "dueAt" : "createdAt";
  const direction = sort === "dueAsc" ? 1 : -1;
  const op = direction === 1 ? "$gt" : "$lt";
  const scope = JSON.stringify([
    actor.id,
    weddingId,
    q,
    status,
    priority,
    eventId,
    mine,
    overdue,
    sort,
  ]);
  function sign(value: string) {
    return (
      value +
      "." +
      createHmac("sha256", process.env.AUTH_SECRET!)
        .update(scope + ":" + value)
        .digest("base64url")
    );
  }
  if (cursor !== undefined) {
    const [timestamp, id] = cursor.split(".");
    if (!id || sign(timestamp + "." + id) !== cursor)
      throw new WeddingError(400, "INVALID_CURSOR");
    const date = timestamp === "none" ? null : new Date(Number(timestamp));
    conditions.push({
      $or: [
        { [field]: date, _id: { [op]: id } },
        { [field]: date ? { [op]: date } : { $ne: null } },
      ],
    });
  }
  const rows = await Task.find({ $and: conditions })
    .sort({ [field]: direction, _id: direction })
    .limit(exporting ? 3001 : limit + 1)
    .lean();
  const tasks = rows.map((row) => taskView(row, now.getTime()));
  const last = rows[limit - 1];
  const hasMore = rows.length > limit;
  return {
    tasks,
    limit,
    hasMore,
    nextCursor: hasMore
      ? sign((last[field]?.getTime() ?? "none") + "." + last._id)
      : null,
  };
}
export function listTasks(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const { tasks, limit, hasMore, nextCursor } = await query(
      req,
      context,
      actor,
    );
    return new WeddingPage(tasks.slice(0, limit), {
      limit,
      hasMore,
      nextCursor,
    });
  });
}
function cell(value: string) {
  const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}
function csvRow(task: TaskView) {
  return [
    task.title,
    task.description ?? "",
    task.status,
    task.priority,
    task.ownerLabel ?? "",
    task.dueAt ?? "",
    task.eventId ?? "",
    task.completedAt ?? "",
    JSON.stringify(task.subtasks),
  ]
    .map(cell)
    .join(",");
}
export function exportTasks(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const { tasks } = await query(req, context, actor, true);
    const csv = [
      "Title,Description,Status,Priority,Owner,Due (UTC),Event ID,Completed (UTC),Subtasks",
      ...tasks.map(csvRow),
    ].join("\r\n");
    if (tasks.length > 3000 || Buffer.byteLength(csv) > 4000000)
      throw new WeddingError(413, "EXPORT_TOO_LARGE");
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="wedding-tasks.csv"',
        "Cache-Control": "private, no-store",
      },
    });
  });
}
