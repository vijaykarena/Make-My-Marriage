export function parseInvitationReference(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value)
    ? value
    : undefined;
}

export function invitationHref(path: string, reference?: string | null) {
  return reference ? path + "?invite=" + encodeURIComponent(reference) : path;
}
