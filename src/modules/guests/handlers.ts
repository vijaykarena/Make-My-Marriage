import { z } from "zod";
import { importByteLimit } from "./batches";
import {
  checkOrigin,
  checkId,
  readBytes,
  readInput,
  weddingRequest,
  WeddingPage,
} from "../wedding/http";
import { requireMember, type Actor } from "../wedding/guards";
import { WeddingError } from "../wedding/service";
import {
  createInput,
  editInput,
  deleteInput,
  duplicateInput,
  bulkInput,
  importInput,
  id,
  sides,
  type BulkItem,
} from "./schema";
import {
  getGuest,
  view,
  changeGuest,
  duplicates,
  activeEvents,
} from "./service";
import { list, parseFilters, summary, categoryOptions } from "./queries";
import { template, preview, exportGuests } from "./csv";

type Context = { params: Promise<{ weddingId: string; guestId?: string }> };
async function workspace(actor: Actor, context: Context) {
  const weddingId = checkId((await context.params).weddingId);
  await requireMember(actor, weddingId);
  return weddingId;
}
function checkAccount(req: Request, actor: Actor) {
  if (req.headers.get("X-Expected-Account-Id") !== actor.id)
    throw new WeddingError(409, "ACCOUNT_CHANGED");
}
function parse<T>(schema: z.ZodType<T>, body: unknown) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new WeddingError(422, "INVALID_INPUT");
  return parsed.data;
}
function write(action: "create" | "edit" | "delete") {
  return (req: Request, context: Context) =>
    weddingRequest(
      async (actor) => {
        const params = await context.params;
        const weddingId = checkId(params.weddingId);
        const guestId = action === "create" ? "" : checkId(params.guestId);
        checkAccount(req, actor);
        const { body, key } = await readInput(
          req,
          action !== "edit",
          32 * 1024,
        );
        if (action === "create") {
          const result = await changeGuest(
            actor,
            weddingId,
            "",
            { action, body: parse(createInput, body) },
            key,
          );
          return {
            guest: result.guest,
            duplicateCandidates: result.duplicateCandidates,
          };
        }
        const result = await changeGuest(
          actor,
          weddingId,
          guestId,
          action === "edit"
            ? { action, body: parse(editInput, body) }
            : { action, body: parse(deleteInput, body) },
          key,
        );
        return result.guest;
      },
      action === "create" ? 201 : action === "delete" ? 204 : 200,
    );
}
export const createGuest = write("create");
export const editGuest = write("edit");
export const deleteGuest = write("delete");

export function guestDetails(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    const { row, invitation } = await getGuest(
      weddingId,
      checkId((await context.params).guestId),
    );
    return view(row, invitation);
  });
}
export function listGuests(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    const { data, page } = await list(
      weddingId,
      parseFilters(new URL(req.url).searchParams),
    );
    return new WeddingPage(data, page);
  });
}
export function guestSummary(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    const { side, eventId } = parse(
      z.strictObject({
        side: z.enum(sides).optional(),
        eventId: id.optional(),
      }),
      Object.fromEntries(new URL(req.url).searchParams),
    );
    const events = await activeEvents(weddingId);
    if (eventId && !events.some((event) => event.id === eventId))
      throw new WeddingError(404, "NOT_FOUND");
    return summary(weddingId, events, side, eventId);
  });
}
export function guestCategories(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    const { q } = parse(
      z.strictObject({ q: z.string().trim().max(80).default("") }),
      Object.fromEntries(new URL(req.url).searchParams),
    );
    return (await categoryOptions(weddingId))
      .filter((name) => name.toLowerCase().includes(q.toLowerCase()))
      .slice(0, 100);
  });
}
export function checkDuplicates(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    const body = parse(duplicateInput, (await readInput(req, false)).body);
    return duplicates(weddingId, body, body.excludeId);
  });
}
export function importTemplate(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    await workspace(actor, context);
    return template();
  });
}
export function exportList(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    const { data } = await list(
      weddingId,
      parseFilters(new URL(req.url).searchParams, true),
      true,
    );
    return exportGuests(data);
  });
}
export function validateImport(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    checkAccount(req, actor);
    checkOrigin(req);
    const type = req.headers.get("content-type") ?? "";
    if (!type.startsWith("multipart/form-data;"))
      throw new WeddingError(415, "UNSUPPORTED_MEDIA_TYPE");
    const bytes = await readBytes(req, 1_000_000 + 4096);
    const form = await new Response(bytes, {
      headers: { "Content-Type": type },
    })
      .formData()
      .catch(() => {
        throw new WeddingError(422, "INVALID_CSV");
      });
    const file = form.get("file");
    if (
      !(file instanceof File) ||
      [...form.keys()].length !== 1 ||
      !file.name.toLowerCase().endsWith(".csv")
    )
      throw new WeddingError(415, "UNSUPPORTED_MEDIA_TYPE");
    if (file.size > 1_000_000) throw new WeddingError(413, "TOO_LARGE");
    return preview(weddingId, new Uint8Array(await file.arrayBuffer()));
  });
}
async function batch(
  actor: Actor,
  weddingId: string,
  key: string,
  changes: Parameters<typeof changeGuest>[3][],
  ids: string[] = [],
) {
  const items: BulkItem[] = [];
  for (const [index, change] of changes.entries()) {
    try {
      const result = await changeGuest(
        actor,
        weddingId,
        ids[index] ?? "",
        change,
        key + ":" + index,
      );
      items.push({ index, id: result.id, status: "SUCCEEDED" });
    } catch (error) {
      if (
        error instanceof WeddingError &&
        [404, 409, 422].includes(error.status)
      )
        items.push({
          index,
          code: error.message,
          status: error.message === "DUPLICATE_REVIEW" ? "SKIPPED" : "FAILED",
        });
      else throw error;
    }
  }
  return items;
}
export function importGuests(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    checkAccount(req, actor);
    const { body, key } = await readInput(req, true, importByteLimit);
    const { rows, acceptDuplicateRowIndexes } = parse(importInput, body);
    const items = await batch(
      actor,
      weddingId,
      key,
      rows.map((body, index) => ({
        action: "create",
        body,
        checkDuplicate: !acceptDuplicateRowIndexes.includes(index),
      })),
    );
    return {
      items,
      createdCount: items.filter((item) => item.status === "SUCCEEDED").length,
      failedCount: items.filter((item) => item.status === "FAILED").length,
      skippedCount: items.filter((item) => item.status === "SKIPPED").length,
    };
  });
}
export function bulkDelete(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    checkAccount(req, actor);
    const { body, key } = await readInput(req);
    const { items } = parse(bulkInput, body);
    return {
      items: await batch(
        actor,
        weddingId,
        key,
        items.map(({ expectedRevision }) => ({
          action: "delete",
          body: { expectedRevision },
        })),
        items.map((item) => item.id),
      ),
    };
  });
}
