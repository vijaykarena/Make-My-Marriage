import { mailEnabled } from "@/integrations/brevo";
import { User } from "@/modules/auth/db";
import { currentUser } from "@/modules/auth/session";
import { Membership } from "@/models/membership";
import { redirect } from "next/navigation";
import { latestPartnerInvitation, requireMember } from "./service";
import { WeddingError } from "../service";

export async function partnerAccess(weddingId: string) {
  const actor = await currentUser();
  if (!actor) redirect("/sign-in");
  try {
    if ((await requireMember(actor, weddingId)) !== "ADMIN") return null;
    const admins = await Membership.find({ weddingId, role: "ADMIN" })
      .sort({ adminSlot: 1 })
      .limit(2)
      .select("userId");
    if (admins.length === 2) {
      const people = await User.find({
        _id: { $in: admins.map((admin) => admin.userId) },
      }).select("name");
      return {
        admins: admins.map(({ userId }) => ({
          id: String(userId),
          name:
            people.find(({ id }) => id === String(userId))?.name ??
            "Wedding administrator",
        })),
        invitation: null,
        emailEnabled: mailEnabled(),
      };
    }
    const latest = await latestPartnerInvitation(actor, weddingId);
    return {
      admins: [],
      invitation:
        latest?.state === "PENDING"
          ? {
              id: latest.id,
              targetEmail: latest.targetEmail,
              expiresAt: latest.expiresAt.toISOString(),
              emailState: latest.emailState,
              linkVersion: latest.linkVersion,
            }
          : null,
      emailEnabled: mailEnabled(),
    };
  } catch (error) {
    if (error instanceof WeddingError && error.status === 401)
      redirect("/sign-in");
    if (error instanceof WeddingError && [403, 404, 410].includes(error.status))
      return null;
    throw error;
  }
}
