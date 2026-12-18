import { cookies } from "next/headers";
import { z } from "zod";
import { limited } from "@/modules/auth/db";
import { readInput, weddingRequest } from "@/modules/wedding/http";
import { WeddingError } from "@/modules/wedding/service";
import { readInvitationContinuations } from "@/modules/wedding/partner-invitations/continuation";
import { acceptPartnerInvitation } from "@/modules/wedding/partner-invitations/service";

const input = z.strictObject({ reference: z.string().regex(/^[a-f0-9]{64}$/) });

export function POST(req: Request) {
  return weddingRequest(async (actor) => {
    const { body } = await readInput(req);
    const parsed = input.safeParse(body);
    if (!parsed.success) throw new WeddingError(422, "INVALID_INPUT");
    if (req.headers.get("X-Expected-Account-Id") !== actor.id)
      throw new WeddingError(409, "ACCOUNT_CHANGED");
    const candidates = await readInvitationContinuations();
    if (!candidates.length) throw new WeddingError(410, "LINK_EXPIRED");
    const candidate = candidates.find(
      ({ reference }) => reference === parsed.data.reference,
    );
    if (!candidate) throw new WeddingError(409, "INVITATION_CHANGED");
    if (await limited("partner-accept", actor.id, 30))
      throw new WeddingError(429, "RATE_LIMITED");
    const wedding = await acceptPartnerInvitation(actor, candidate.hash);
    (await cookies()).delete(candidate.name);
    return wedding;
  });
}
