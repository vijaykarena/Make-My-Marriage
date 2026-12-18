import { after } from "next/server";
import { mailEnabled } from "@/integrations/brevo";
import { limited } from "@/modules/auth/db";
import { readInput, weddingRequest } from "../http";
import { WeddingError } from "../service";
import { copyLinkInput, createInvitationInput, resendInput } from "./schema";
import { issuePartnerLink, revokePartnerInvitation } from "./service";
import { dispatchInvitation, partnerLink } from "./email";

type Params = { weddingId: string; invitationId?: string };
export function checkId(value?: string) {
  if (!value || !/^[a-f0-9]{24}$/.test(value))
    throw new WeddingError(400, "INVALID_ID");
  return value;
}

export function parseAction(
  action: "create" | "resend" | "copy",
  id: string,
  body: unknown,
) {
  if (action === "create") {
    const parsed = createInvitationInput.safeParse(body);
    if (parsed.success) return { action, ...parsed.data };
  }
  if (action === "resend") {
    const parsed = resendInput.safeParse(body);
    if (parsed.success) return { action, id, ...parsed.data };
  }
  if (action === "copy" && copyLinkInput.safeParse(body).success)
    return { action, id, sendEmail: false } as const;
  throw new WeddingError(422, "INVALID_INPUT");
}

function mutation(
  action: "create" | "copy" | "resend" | "revoke",
  status: number,
) {
  return (req: Request, context: { params: Promise<Params> }) =>
    weddingRequest(async (actor) => {
      const params = await context.params;
      const weddingId = checkId(params.weddingId);
      const id = action === "create" ? "" : checkId(params.invitationId);
      if (req.headers.get("X-Expected-Account-Id") !== actor.id)
        throw new WeddingError(409, "ACCOUNT_CHANGED");
      const { key, body } = await readInput(req, action !== "revoke");
      if (action === "revoke")
        return revokePartnerInvitation(actor, weddingId, id, body);
      const request = parseAction(action, id, body);
      if (request.sendEmail && !mailEnabled())
        throw new WeddingError(503, "EMAIL_DISABLED");
      if (await limited("partner-links", actor.id, 30))
        throw new WeddingError(429, "RATE_LIMITED");
      const { invitation, version, token } = await issuePartnerLink(
        actor,
        weddingId,
        request,
        key,
      );
      if (request.sendEmail) {
        if (invitation.emailState === "QUEUED")
          after(async () => {
            try {
              await dispatchInvitation(invitation.id, version);
            } catch {
              console.error("Partner invitation dispatch interrupted");
            }
          });
        return { invitation };
      }
      if (!token) throw new WeddingError(409, "LINK_ALREADY_ISSUED");
      const link = partnerLink(token);
      return action === "copy"
        ? { link, expiresAt: invitation.expiresAt, linkVersion: version }
        : { invitation, link };
    }, status);
}

export const create = mutation("create", 201);
export const resend = mutation("resend", 200);
export const copyLink = mutation("copy", 200);
export const revoke = mutation("revoke", 204);
