import { randomBytes } from "node:crypto";
import { BrevoRejection, sendTransactionalEmail } from "@/integrations/brevo";
import { WorkspaceInvitation } from "@/models/workspace-invitation";
import { Wedding } from "@/models/wedding";
import { Membership } from "@/models/membership";
import { connect } from "@/lib/db";
import { finishResend, stageEmailToken } from "./service";

export function partnerLink(token: string) {
  const url = new URL("/partner-invitation", process.env.APP_BASE_URL);
  url.hash = "token=" + token;
  return url.toString();
}

// The invitation itself holds the queued work. Only one worker can claim a version.
export async function dispatchInvitation(id: string, version: number) {
  await connect();
  const invite = await WorkspaceInvitation.findOneAndUpdate(
    {
      _id: id,
      purpose: "PARTNER",
      tokenVersion: version,
      emailState: "QUEUED",
      revokedAt: null,
      consumedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { emailState: "SENDING" },
    { returnDocument: "after" },
  );
  if (!invite) return;
  const weddingId = String(invite.weddingId);
  const wedding = await Wedding.exists({
    _id: weddingId,
    status: "ACTIVE",
    expiresAt: { $gt: new Date() },
  });
  const admin = await Membership.exists({
    weddingId,
    userId: invite.issuedBy,
    role: "ADMIN",
  });
  if (!wedding || !admin) {
    await WorkspaceInvitation.updateOne(
      { _id: id, tokenVersion: version, emailState: "SENDING" },
      { emailState: "SUPPRESSED" },
    );
    return;
  }
  const token = randomBytes(32).toString("base64url");
  const attempt = { id, weddingId, version, token };
  if (!(await stageEmailToken(attempt))) return;
  let state: "ACCEPTED" | "FAILED" | "UNKNOWN";
  try {
    await sendTransactionalEmail({
      email: invite.targetEmail,
      subject: "Your partner invited you to Make My Marriage",
      textContent: [
        "You’re invited to plan a wedding as an equal administrator.",
        "Open this invitation and sign in with the email address that received it.",
        partnerLink(token),
        "This invitation expires on " +
          invite.expiresAt.toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
          }) +
          " IST.",
        "If you weren’t expecting this invitation, you can ignore this email.",
      ].join("\n\n"),
    });
    state = "ACCEPTED";
  } catch (error) {
    state = error instanceof BrevoRejection ? "FAILED" : "UNKNOWN";
  }
  await finishResend(attempt, state);
}
