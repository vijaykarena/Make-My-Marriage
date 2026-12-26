import { GuestInvitation, Guest } from "@/models/guest";
import { Membership } from "@/models/membership";
import { Wedding } from "@/models/wedding";
import { BrevoRejection, sendTransactionalEmail } from "@/integrations/brevo";
import { connect } from "@/lib/db";
import { link } from "./links";

export async function dispatch(id: string, version: number, reminder: boolean) {
  await connect();
  const scope = { _id: id, emailVersion: version, revokedAt: null };
  const invitation = await GuestInvitation.findOneAndUpdate(
    { ...scope, emailState: "QUEUED" },
    { emailState: "SENDING" },
    { returnDocument: "after" },
  ).select("+tokenCiphertext");
  if (!invitation) return;
  const { weddingId, guestId, issuedBy } = invitation;
  const [guest, wedding, member] = await Promise.all([
    Guest.findOne({ weddingId, _id: guestId, invitationId: id }),
    Wedding.findOne({
      _id: weddingId,
      status: "ACTIVE",
      expiresAt: { $gt: new Date() },
    }),
    Membership.exists({ weddingId, userId: issuedBy }),
  ]);
  let emailState = "SUPPRESSED";
  if (
    guest?.email &&
    wedding &&
    member &&
    invitation.tokenCiphertext &&
    invitation.invitedEventIds.length &&
    (!reminder ||
      (invitation.rsvpState === "PENDING" &&
        (!invitation.rsvpDeadlineAt ||
          invitation.rsvpDeadlineAt.getTime() > Date.now())))
  ) {
    try {
      await sendTransactionalEmail({
        email: guest.email,
        subject: reminder ? "A reminder to RSVP" : "Your wedding invitation",
        textContent: [
          "Hello " + guest.name + ",",
          wedding.bride.name +
            " and " +
            wedding.groom.name +
            " invite you to celebrate their wedding.",
          "Open your private invitation to see your ceremonies and respond.",
          link(id, invitation.tokenCiphertext),
        ].join("\n\n"),
      });
      emailState = "ACCEPTED";
    } catch (error) {
      emailState = error instanceof BrevoRejection ? "FAILED" : "UNKNOWN";
    }
  }
  await GuestInvitation.updateOne(
    { ...scope, emailState: "SENDING" },
    {
      emailState,
      ...(emailState === "ACCEPTED" && { lastEmailAt: new Date() }),
    },
  );
}
