import { createHash } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { connect } from "@/lib/db";
import { Task, TaskReceipt, type TaskRecord } from "@/models/task";
import { WeddingEvent } from "@/models/event";
import { lockMember, type Actor } from "../wedding/guards";
import { WeddingError } from "../wedding/service";
import { checklist, templateKey } from "./checklist";
import type { TaskAction, TaskView } from "./schema";

export function taskView(
  row: TaskRecord & { _id: mongoose.Types.ObjectId },
  now = Date.now(),
): TaskView {
  return {
    id: String(row._id),
    title: row.title,
    description: row.description,
    priority: row.priority,
    status: row.status,
    dueAt: row.dueAt?.toISOString(),
    overdue:
      !!row.dueAt && row.dueAt.getTime() < now && row.status !== "COMPLETED",
    eventId: row.eventId?.toString(),
    revision: row.revision,
    createdBy: String(row.createdBy),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    claimedBy: row.claimedBy?.toString() ?? null,
    claimedAt: row.claimedAt?.toISOString() ?? null,
    ownerLabel: row.ownerLabel,
    completedAt: row.completedAt?.toISOString() ?? null,
    completedBy: row.completedBy?.toString(),
    subtasks: row.subtasks.map((sub) => ({
      id: String(sub._id),
      title: sub.title,
      done: sub.done,
      doneAt: sub.doneAt?.toISOString(),
      doneBy: sub.doneBy?.toString(),
    })),
  };
}
export async function getTask(
  weddingId: string,
  id: string,
  session?: ClientSession,
) {
  const task = await Task.findOne({ _id: id, weddingId }).session(
    session ?? null,
  );
  if (!task) throw new WeddingError(404, "NOT_FOUND");
  return task;
}
export async function taskSummary(weddingId: string) {
  const now = new Date();
  const [total, completed, overdue] = await Promise.all([
    Task.countDocuments({ weddingId }),
    Task.countDocuments({ weddingId, status: "COMPLETED" }),
    Task.countDocuments({
      weddingId,
      status: { $ne: "COMPLETED" },
      dueAt: { $lt: now },
    }),
  ]);
  return { total, completed, overdue };
}
export async function taskBoard(weddingId: string) {
  const rows = await Task.find({ weddingId }).sort({ dueAt: 1, _id: 1 }).lean();
  const now = Date.now();
  return rows.map((row) => taskView(row, now));
}
async function importChecklist(
  weddingId: string,
  actorId: string,
  keys: string[] | undefined,
  session: ClientSession,
) {
  const items = checklist.items.filter(
    (item) => !keys || keys.includes(item.key),
  );
  const existing = await Task.find({
    weddingId,
    templateKey: { $in: items.map((item) => templateKey(item.key)) },
  })
    .select("templateKey")
    .session(session);
  const imported = new Set(existing.map((row) => row.templateKey));
  const missing = items.filter((item) => !imported.has(templateKey(item.key)));
  const created = await Task.insertMany(
    missing.map((item) => ({
      weddingId,
      title: item.title,
      priority: item.priority,
      templateKey: templateKey(item.key),
      createdBy: actorId,
      updatedBy: actorId,
    })),
    { session },
  );
  return {
    taskIds: created.map((row) => String(row._id)),
    skippedCount: existing.length,
    createdCount: created.length,
  };
}

type TaskDocument = Awaited<ReturnType<typeof getTask>>;
type Transition = "claim" | "release" | "complete" | "reopen";
function transition(
  task: TaskDocument,
  action: Transition,
  userId: mongoose.Types.ObjectId,
  name: string,
  admin: boolean,
) {
  const owner = task.claimedBy?.equals(userId);
  if (action === "claim") {
    if (owner && task.status === "IN_PROGRESS") return false;
    if (task.status === "IN_PROGRESS")
      throw new WeddingError(409, "TASK_ALREADY_CLAIMED");
    if (task.status !== "AVAILABLE" || task.claimedBy)
      throw new WeddingError(409, "INVALID_TASK_STATE");
    task.set({
      status: "IN_PROGRESS",
      claimedBy: userId,
      claimedAt: new Date(),
      ownerLabel: name,
    });
    return true;
  }
  if (task.status !== (action === "reopen" ? "COMPLETED" : "IN_PROGRESS"))
    throw new WeddingError(409, "INVALID_TASK_STATE");
  if (!owner && !admin) throw new WeddingError(403, "TASK_NOT_OWNER");
  if (action === "complete")
    task.set({
      status: "COMPLETED",
      completedBy: userId,
      completedAt: new Date(),
    });
  else
    task.set({
      status: "AVAILABLE",
      claimedBy: null,
      claimedAt: null,
      ownerLabel: undefined,
      completedBy: undefined,
      completedAt: null,
    });
  return true;
}
function updateSubtask(
  task: TaskDocument,
  request: Extract<
    TaskAction,
    { action: "addSubtask" | "editSubtask" | "removeSubtask" }
  >,
  id: string,
  userId: mongoose.Types.ObjectId,
) {
  if (request.action === "addSubtask") {
    if (task.subtasks.length >= 50)
      throw new WeddingError(422, "SUBTASK_LIMIT");
    task.subtasks.push({ title: request.body.title, done: false });
    return;
  }
  const sub = task.subtasks.id(id);
  if (!sub) throw new WeddingError(404, "NOT_FOUND");
  if (request.action === "removeSubtask") {
    sub.deleteOne();
    return;
  }
  if (request.body.title !== undefined) sub.title = request.body.title;
  if (request.body.done !== undefined && request.body.done !== sub.done) {
    sub.done = request.body.done;
    sub.doneAt = sub.done ? new Date() : undefined;
    sub.doneBy = sub.done ? userId : undefined;
  }
}
function hash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export async function changeTask(
  actor: Actor,
  weddingId: string,
  id: string,
  request: TaskAction,
  key: string,
  subtaskId = "",
) {
  await connect();
  await Promise.all([Task.init(), TaskReceipt.init()]);
  const { action, body } = request;
  const scope = key
    ? hash([actor.id, weddingId, id, subtaskId, action, key])
    : null;
  return mongoose.connection.transaction(async (session) => {
    const { user, member } = await lockMember(actor, weddingId, session);
    const prior = scope && (await TaskReceipt.findById(scope).session(session));
    if (prior) {
      if (prior.digest !== hash(body))
        throw new WeddingError(409, "IDEMPOTENCY_CONFLICT");
      if (action === "import")
        return {
          taskIds: prior.taskIds,
          createdCount: prior.taskIds.length,
          skippedCount: prior.skippedCount,
        };
      return taskView(await getTask(weddingId, prior.taskIds[0], session));
    }
    async function remember(taskIds: string[], skippedCount = 0) {
      if (scope)
        await TaskReceipt.create(
          [
            {
              _id: scope,
              digest: hash(body),
              weddingId,
              taskIds,
              skippedCount,
              expiresAt: new Date(Date.now() + 86400000),
            },
          ],
          { session },
        );
    }
    if (request.action === "import") {
      const result = await importChecklist(
        weddingId,
        actor.id,
        request.body.itemKeys,
        session,
      );
      await remember(result.taskIds, result.skippedCount);
      return result;
    }
    if (
      "eventId" in body &&
      body.eventId &&
      !(await WeddingEvent.exists({
        _id: body.eventId,
        weddingId,
        cancelledAt: null,
      }).session(session))
    )
      throw new WeddingError(422, "INVALID_EVENT");
    const task =
      request.action === "create"
        ? new Task({ ...request.body, weddingId, createdBy: user._id })
        : await getTask(weddingId, id, session);
    if ("expectedRevision" in body && task.revision !== body.expectedRevision)
      throw new WeddingError(409, "STALE_REVISION");
    if (request.action === "delete") {
      await task.deleteOne({ session });
      return;
    }
    if (request.action === "create") {
      for (const item of task.subtasks)
        if (item.done) {
          item.doneAt = new Date();
          item.doneBy = user._id;
        }
    } else if (request.action === "edit") {
      const { title, description, priority, eventId, dueAt } = request.body;
      if (title !== undefined) task.title = title;
      if (description !== undefined) task.description = description;
      if (priority !== undefined) task.priority = priority;
      if (eventId !== undefined)
        task.eventId = eventId
          ? new mongoose.Types.ObjectId(eventId)
          : undefined;
      if (dueAt !== undefined) task.dueAt = dueAt ? new Date(dueAt) : undefined;
    } else if (
      request.action === "addSubtask" ||
      request.action === "editSubtask" ||
      request.action === "removeSubtask"
    ) {
      updateSubtask(task, request, subtaskId, user._id);
    } else if (
      !transition(
        task,
        request.action,
        user._id,
        user.name,
        member.role === "ADMIN",
      )
    )
      return taskView(task);
    task.updatedBy = user._id;
    if (!task.isNew) task.revision++;
    await task.save({ session });
    await remember([String(task._id)]);
    return taskView(task);
  });
}
