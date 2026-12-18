import { after } from "next/server";
import { connect, limited } from "@/modules/auth/db";
import { clientAddress } from "@/modules/auth/client-address";
import { requests, type Action } from "@/modules/auth/schema";
import { mailEnabled } from "@/integrations/brevo";
import { consume, dispatch, enqueue } from "@/modules/auth/links";
import { resolveInvitationContinuation } from "@/modules/wedding/partner-invitations/continuation";
import { parseInvitationReference } from "@/modules/wedding/partner-invitations/navigation";

export async function handleAuthRequest(req: Request, key: Action) {
  const requestId = crypto.randomUUID();
  function reply(status: number, data: object | string) {
    const headers: Record<string, string> = {
      "Cache-Control": "no-store",
      "X-Request-Id": requestId,
    };
    if (status === 429)
      headers["Retry-After"] = String(
        900 - (Math.floor(Date.now() / 1000) % 900),
      );
    return Response.json(
      typeof data === "string"
        ? { error: { code: data, requestId } }
        : { data, meta: { requestId } },
      { status, headers },
    );
  }

  if (!process.env.APP_BASE_URL) return reply(503, "UNAVAILABLE");
  if (req.headers.get("origin") !== new URL(process.env.APP_BASE_URL).origin)
    return reply(403, "FORBIDDEN");
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reply(415, "UNSUPPORTED_MEDIA_TYPE");
  if (new URL(req.url).search) return reply(422, "INVALID_INPUT");
  const address = clientAddress(req.headers);
  if (!address) return reply(503, "UNAVAILABLE");
  const reader = req.body?.getReader();
  if (!reader) return reply(400, "INVALID_JSON");
  let raw = "";
  const decoder = new TextDecoder();
  let bytes = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 8192) {
      await reader.cancel();
      return reply(413, "TOO_LARGE");
    }
    raw += decoder.decode(value, { stream: true });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw + decoder.decode());
  } catch {
    return reply(400, "INVALID_JSON");
  }
  const parsed = requests[key].safeParse(body);
  if (!parsed.success) return reply(422, "INVALID_INPUT");
  const input = parsed.data;
  let stage = "database connection";
  try {
    if ("email" in input && !mailEnabled()) return reply(503, "EMAIL_DISABLED");
    await connect();
    stage = "rate limiting";
    if (await limited("auth-ip", address, 80))
      return reply(429, "RATE_LIMITED");
    if ("email" in input) {
      if (await limited(key, input.email.toLowerCase(), 5))
        return reply(429, "RATE_LIMITED");
      stage = "email queue";
      const reference =
        key === "register" || key === "resend-verification"
          ? parseInvitationReference(req.headers.get("X-Invitation-Reference"))
          : undefined;
      const email = input.email.toLowerCase();
      const continuation = reference
        ? await resolveInvitationContinuation(email, reference).catch(
            () => null,
          )
        : null;
      const id = await enqueue(
        key,
        input,
        continuation?.targetEmail === email ? reference : undefined,
      );
      if (id)
        after(async () => {
          try {
            await dispatch(id);
          } catch {
            console.error("Account email dispatch failed");
          }
        });
      return reply(202, { state: "ACCEPTED" });
    }
    stage = "token consumption";
    if (!(await consume(input))) return reply(410, "LINK_EXPIRED");
    return reply(200, key === "verify" ? { verified: true } : { reset: true });
  } catch (error) {
    // Raw driver messages can contain credentials or personal information.
    const code =
      error instanceof Error && "code" in error ? error.code : undefined;
    console.error(
      "Account request failed " +
        JSON.stringify({
          requestId,
          action: key,
          stage,
          error: error instanceof Error ? error.name : "UnknownError",
          code:
            typeof code === "string" || typeof code === "number"
              ? code
              : undefined,
        }),
    );
    return reply(503, "UNAVAILABLE");
  }
}
