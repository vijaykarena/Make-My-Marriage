import { after } from "next/server";
import { z } from "zod";
import { mailEnabled } from "@/integrations/brevo";
import { limited } from "../auth/db";
import {
  checkId,
  readInput,
  weddingRequest,
  WeddingPage,
} from "../wedding/http";
import { WeddingError } from "../wedding/service";
import { requireMember, type Actor } from "../wedding/guards";
import { Wedding } from "@/models/wedding";
import { activeEvents, getGuest } from "../guests/service";
import { list, parseFilters, summary } from "../guests/queries";
import { id as objectId } from "../guests/schema";
import {
  bindBulkSend,
  getInvitation,
  guestView,
  memberView,
  manage,
} from "./service";
import { parse, empty, confirm, deadline, correction, bulk } from "./schema";
import { dispatch } from "./email";

type Context = {
  params: Promise<{ weddingId: string; invitationId?: string }>;
};
async function workspace(actor: Actor, context: Context) {
  const { weddingId } = await context.params;
  await requireMember(actor, checkId(weddingId));
  return weddingId;
}
function account(req: Request, actor: Actor) {
  if (req.headers.get("X-Expected-Account-Id") !== actor.id)
    throw new WeddingError(409, "ACCOUNT_CHANGED");
}
export function details(req: Request, context: Context) {
  return weddingRequest(async (actor) =>
    memberView(
      await getInvitation(
        await workspace(actor, context),
        checkId((await context.params).invitationId),
      ),
    ),
  );
}
export function preview(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    const pair = await getInvitation(
      weddingId,
      checkId((await context.params).invitationId),
    );
    const wedding = await Wedding.findById(weddingId);
    if (
      !wedding ||
      wedding.status !== "ACTIVE" ||
      wedding.expiresAt.getTime() <= Date.now()
    )
      throw new WeddingError(410, "WORKSPACE_UNAVAILABLE");
    return guestView(pair, wedding);
  });
}
export function listInvitations(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    const filter = parseFilters(new URL(req.url).searchParams);
    const { pairs, page } = await list(weddingId, filter);
    return new WeddingPage(pairs.map(memberView), page);
  });
}
export function existing(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    account(req, actor);
    const { guestId } = parse(
      z.strictObject({ guestId: objectId }),
      (await readInput(req)).body,
    );
    const { row, invitation } = await getGuest(weddingId, guestId);
    return memberView({ guest: row, invitation });
  });
}
export function attendance(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    const { eventId } = parse(
      z.strictObject({ eventId: objectId.optional() }),
      Object.fromEntries(new URL(req.url).searchParams),
    );
    const events = await activeEvents(weddingId);
    if (eventId && !events.some((event) => event.id === eventId))
      throw new WeddingError(404, "NOT_FOUND");
    return (await summary(weddingId, events, undefined, eventId)).perEvent;
  });
}

async function queue(
  actor: Actor,
  weddingId: string,
  id: string,
  action: "send" | "resend" | "remind",
  key: string,
) {
  if (!mailEnabled()) throw new WeddingError(503, "EMAIL_DISABLED");
  const queued = await manage(actor, weddingId, id, action, null, key);
  if (!("version" in queued) || queued.version === undefined)
    throw new WeddingError(503, "UNAVAILABLE");
  const version = queued.version;
  after(async () => {
    try {
      await dispatch(id, version, action === "remind");
    } catch {
      console.error("Guest invitation dispatch interrupted");
    }
  });
  return { resourceId: id, state: "QUEUED", emailState: "QUEUED" };
}
function write(action: Parameters<typeof manage>[3]) {
  const email = action === "send" || action === "resend" || action === "remind";
  return (req: Request, context: Context) =>
    weddingRequest(
      async (actor) => {
        const weddingId = await workspace(actor, context);
        const id = checkId((await context.params).invitationId);
        account(req, actor);
        const { body, key } = await readInput(
          req,
          action !== "copy-link" && action !== "deadline",
        );
        if (email) {
          parse(empty, body);
          if (await limited("guest-email", actor.id, 100))
            throw new WeddingError(429, "RATE_LIMITED");
          return queue(actor, weddingId, id, action, key);
        }
        const input =
          action === "correct-rsvp"
            ? parse(correction, body)
            : action === "deadline"
              ? parse(deadline, body)
              : action === "copy-link"
                ? null
                : parse(confirm, body);
        if (action === "copy-link") parse(empty, body);
        const result = await manage(actor, weddingId, id, action, input, key);
        if (action === "copy-link" && "link" in result)
          return { link: result.link, tokenVersion: result.tokenVersion };
        return result;
      },
      email ? 202 : 200,
    );
}
export const copy = write("copy-link");
export const rotate = write("rotate");
export const revoke = write("revoke");
export const restore = write("restore");
export const send = write("send");
export const resend = write("resend");
export const remind = write("remind");
export const correct = write("correct-rsvp");
export const setDeadline = write("deadline");
export function bulkSend(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    account(req, actor);
    const { key, body } = await readInput(req);
    const { ids, mode } = parse(bulk, body);
    if (!mailEnabled()) throw new WeddingError(503, "EMAIL_DISABLED");
    const scope = await bindBulkSend(actor, weddingId, key, { ids, mode });
    const items = [];
    for (const [index, id] of ids.entries()) {
      try {
        if (await limited("guest-email", actor.id, 100))
          throw new WeddingError(429, "RATE_LIMITED");
        await queue(
          actor,
          weddingId,
          id,
          mode === "SEND" ? "send" : "remind",
          scope + ":" + index,
        );
        items.push({ index, id, status: "SUCCEEDED" });
      } catch (error) {
        if (!(error instanceof WeddingError) || error.status >= 500)
          throw error;
        items.push({
          index,
          id,
          status: error.message === "EMAIL_REQUIRED" ? "SKIPPED" : "FAILED",
          code: error.message,
        });
      }
    }
    return { items };
  }, 202);
}
