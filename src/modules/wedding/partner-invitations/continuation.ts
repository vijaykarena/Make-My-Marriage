import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { WeddingError } from "../service";
import { findInvitationForPreview, previewReference } from "./service";
import { invitationHref } from "./navigation";

const invitationCookie = "mmm-partner-invitation";
export const invitationPath = "/partner-invitation";
const oneDay = 24 * 60 * 60 * 1000;

function signature(value: string) {
  if (!process.env.AUTH_SECRET) throw Error("Missing auth secret");
  return createHmac("sha256", process.env.AUTH_SECRET)
    .update("partner-invitation:" + value)
    .digest("hex");
}

export function sealInvitation(tokenHash: string, expiresAt: Date) {
  const issuedAt = Date.now();
  const expires = Math.min(expiresAt.getTime(), issuedAt + oneDay);
  const value = [tokenHash, expires, issuedAt].join(".");
  const reference = previewReference(tokenHash);
  return {
    name: invitationCookie + "-" + reference,
    reference,
    value: value + "." + signature(value),
    expires: new Date(expires),
  };
}

export async function readInvitationContinuations() {
  const candidates = [];
  for (const { name, value } of (await cookies()).getAll()) {
    if (name !== invitationCookie && !name.startsWith(invitationCookie + "-"))
      continue;
    const parts = value.split(".");
    const mac = parts.pop() ?? "";
    const [hash, expires, issuedAt] = parts;
    if (
      !/^[a-f0-9]{64}$/.test(hash ?? "") ||
      !/^\d{13}$/.test(expires ?? "") ||
      Number(expires) <= Date.now() ||
      !/^[a-f0-9]{64}$/.test(mac)
    )
      continue;
    const reference = previewReference(hash);
    const legacy = name === invitationCookie;
    if (
      legacy
        ? parts.length !== 2
        : name !== invitationCookie + "-" + reference ||
          parts.length !== 3 ||
          !/^\d{13}$/.test(issuedAt ?? "")
    )
      continue;
    if (
      timingSafeEqual(
        Buffer.from(mac, "hex"),
        Buffer.from(signature(parts.join(".")), "hex"),
      )
    )
      candidates.push({
        name,
        hash,
        reference,
        issuedAt: Number(issuedAt ?? 0),
      });
  }
  return candidates.sort((a, b) => b.issuedAt - a.issuedAt);
}

export async function resolveInvitationContinuation(
  email?: string,
  reference?: string,
) {
  let fallback;
  let unavailable;
  for (const candidate of await readInvitationContinuations()) {
    if (reference && candidate.reference !== reference) continue;
    try {
      const details = await findInvitationForPreview(candidate.hash);
      const valid = { ...details, reference: candidate.reference };
      if (!email || details.targetEmail === email.toLowerCase()) return valid;
      fallback ??= valid;
    } catch (error) {
      if (
        !(error instanceof WeddingError) ||
        (error.status !== 404 && error.status !== 410)
      )
        throw error;
      unavailable ??= error;
    }
  }
  if (fallback) return fallback;
  throw unavailable ?? new WeddingError(404, "NOT_FOUND");
}

export async function invitationDestination(
  email?: string,
  selectedReference?: string,
) {
  try {
    const { reference, targetEmail } = await resolveInvitationContinuation(
      email,
      selectedReference,
    );
    if (selectedReference || (email && targetEmail === email.toLowerCase()))
      return invitationHref(invitationPath, reference);
  } catch {
    // The optional invitation must not interrupt ordinary account access.
  }
  return "/welcome";
}
