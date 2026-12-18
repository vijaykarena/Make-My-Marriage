import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { connect, limited } from "@/modules/auth/db";
import { clientAddress } from "@/modules/auth/client-address";
import { currentUser } from "@/modules/auth/session";
import { readInput } from "@/modules/wedding/http";
import { WeddingError } from "@/modules/wedding/service";
import { tokenInput } from "@/modules/wedding/partner-invitations/schema";
import { findInvitationForPreview } from "@/modules/wedding/partner-invitations/service";
import {
  resolveInvitationContinuation,
  sealInvitation,
} from "@/modules/wedding/partner-invitations/continuation";

function reply(data: object, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

function failure(error: unknown) {
  // Another tab may have established a valid continuation in this browser.
  return error instanceof WeddingError
    ? reply({ error: { code: error.message } }, error.status)
    : reply({ error: { code: "UNAVAILABLE" } }, 503);
}

export async function POST(req: Request) {
  try {
    const { body } = await readInput(req, false);
    const parsed = tokenInput.safeParse(body);
    if (!parsed.success) throw new WeddingError(404, "NOT_FOUND");
    const address = clientAddress(req.headers);
    if (!address) throw new WeddingError(503, "UNAVAILABLE");
    await connect();
    if (await limited("partner-preview", address, 60))
      throw new WeddingError(429, "RATE_LIMITED");
    const hash = createHash("sha256").update(parsed.data.token).digest("hex");
    const { preview } = await findInvitationForPreview(hash);
    const { name, value, expires, reference } = sealInvitation(
      hash,
      preview.expiresAt,
    );
    const response = reply({ data: { ...preview, reference } });
    response.cookies.set(name, value, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      expires,
      secure: new URL(process.env.APP_BASE_URL!).protocol === "https:",
    });
    return response;
  } catch (error) {
    return failure(error);
  }
}

export async function GET(req: Request) {
  try {
    const actor = await currentUser();
    const { preview, targetEmail, reference } =
      await resolveInvitationContinuation(
        actor?.email ?? undefined,
        req.headers.get("X-Invitation-Reference") ?? undefined,
      );
    if (actor && actor.email?.toLowerCase() !== targetEmail)
      return reply({
        data: { state: "mismatch", email: actor.email, reference },
      });
    return reply({
      data: actor
        ? {
            ...preview,
            state: "ready",
            accountId: actor.id,
            reference,
          }
        : { ...preview, state: "signed-out", reference },
    });
  } catch (error) {
    return failure(error);
  }
}
