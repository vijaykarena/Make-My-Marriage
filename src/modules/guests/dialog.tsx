import { useState, useRef, useEffect } from "react";
import { X } from "lucide-react";
import Link from "next/link";
import { GuestForm } from "./form";
import { GuestImport } from "./import";
import type { GuestView } from "./service";
import type { GuestPage } from "./queries";
import type { GuestInput, DuplicateHint, BulkItem } from "./schema";

export type Panel = "create" | "import" | GuestView | GuestView[];
type Props = {
  panel: Panel;
  weddingId: string;
  accountId: string;
  events: GuestPage["events"];
  categories: string[];
  close: (message?: string) => void;
  stale: boolean;
};
const errors: Record<string, string> = {
  INVALID_EVENT:
    "A ceremony changed. Refresh the guest list and choose an active ceremony.",
  STALE_REVISION:
    "This guest changed. Close the window and review the latest details.",
  INVALID_CSV: "Check the CSV format and column names against the template.",
  TOO_MANY_ROWS: "Use a file with at most 1,000 rows.",
  TOO_LARGE: "Use a CSV smaller than 1 MB or fewer rows per batch.",
  UNSUPPORTED_MEDIA_TYPE: "Choose a CSV file.",
  INVALID_INPUT: "Check the guest details and try again.",
};
export function GuestDialog({
  panel,
  weddingId,
  accountId,
  events,
  categories,
  close,
  stale,
}: Props) {
  const guest =
    typeof panel === "object" && !Array.isArray(panel) ? panel : undefined;
  const [mode, setMode] = useState<"edit" | "details" | "delete">(
    guest ? "details" : Array.isArray(panel) ? "delete" : "edit",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [matches, setMatches] = useState<DuplicateHint[]>([]);
  const [draft, setDraft] = useState<GuestInput>();
  const modal = useRef<HTMLDialogElement>(null);
  const retry = useRef<{ request: string; key: string } | null>(null);
  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const url = "/api/v1/weddings/" + weddingId + "/guests";
  const title =
    panel === "import"
      ? "Import guests"
      : mode === "delete"
        ? "Remove guests?"
        : mode === "edit"
          ? guest
            ? "Edit guest"
            : "Add guest"
          : guest?.name;
  async function send(
    path: string,
    method: string,
    body: object,
    key?: string,
  ) {
    setBusy(true);
    setError("");
    try {
      const file = body instanceof FormData;
      const payload = file ? body : JSON.stringify(body);
      const request = method + path + payload;
      if (retry.current?.request !== request)
        retry.current = { request, key: crypto.randomUUID() };
      const response = await fetch(url + path, {
        method,
        headers: {
          "X-Expected-Account-Id": accountId,
          "Idempotency-Key": key ?? retry.current.key,
          ...(file ? {} : { "Content-Type": "application/json" }),
        },
        body: payload,
      });
      const { data, error: failure } =
        response.status === 204 ? { data: true } : await response.json();
      if (
        response.status === 401 ||
        response.status === 410 ||
        failure?.code === "ACCOUNT_CHANGED"
      ) {
        window.location.replace("/dashboard");
        return;
      }
      if (!response.ok) {
        setError(
          errors[failure.code] ?? "Couldn’t save the guest details. Try again.",
        );
        return;
      }
      retry.current = null;
      return data;
    } catch {
      setError(
        "Couldn’t reach the server. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function save(input: GuestInput, confirmed = false) {
    if (!confirmed) {
      const hints = await send("/duplicates", "POST", {
        name: input.name,
        email: input.email,
        phone: input.phone,
        excludeId: guest?.id,
      });
      if (!hints) return;
      if (hints.length) {
        setMatches(hints);
        setDraft(input);
        return;
      }
    }
    const result = await send(
      guest ? "/" + guest.id : "",
      guest ? "PATCH" : "POST",
      { ...input, expectedRevision: guest?.revision },
    );
    if (result) close(guest ? "Guest updated." : "Guest added.");
  }
  async function remove() {
    if (Array.isArray(panel)) {
      const result = await send("/bulk-delete", "POST", {
        confirm: true,
        items: panel.map((row) => ({
          id: row.id,
          expectedRevision: row.revision,
        })),
      });
      if (result) {
        const removed = result.items.filter(
          (item: BulkItem) => item.status === "SUCCEEDED",
        ).length;
        close(
          removed + " removed · " + (panel.length - removed) + " need review.",
        );
      }
    } else if (
      guest &&
      (await send("/" + guest.id, "DELETE", {
        expectedRevision: guest.revision,
        confirm: true,
      }))
    )
      close("Guest removed.");
  }
  return (
    <dialog
      ref={modal}
      className="guest-dialog"
      aria-labelledby="guest-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="guest-row">
        <h2 id="guest-title">{title}</h2>
        <button aria-label="Close" disabled={busy} onClick={() => close()}>
          <X size={20} />
        </button>
      </div>
      {stale ? (
        <p role="alert">
          This guest changed. Close the window to see the latest details.
        </p>
      ) : panel === "import" ? (
        <GuestImport
          events={events}
          url={url}
          busy={busy}
          send={send}
          close={close}
        />
      ) : mode === "delete" ? (
        <>
          <p>
            Remove{" "}
            {Array.isArray(panel)
              ? panel.length + " selected entries"
              : guest?.name}{" "}
            and their invitation records from this wedding?
          </p>
          <div className="guest-actions">
            <button
              disabled={busy}
              onClick={() =>
                Array.isArray(panel) ? close() : setMode("details")
              }
            >
              Go back
            </button>
            <button className="guest-primary" disabled={busy} onClick={remove}>
              Confirm removal
            </button>
          </div>
        </>
      ) : mode === "edit" ? (
        <>
          <div hidden={!!draft}>
            <GuestForm
              guest={guest}
              events={events}
              categories={categories}
              busy={busy}
              save={save}
              error={setError}
            />
          </div>
          {draft && (
            <>
              <p>Possible matches for {draft.name}</p>
              {matches.map((item) => (
                <p key={item.guestId}>
                  {item.name} · Matching {item.matchedFields.join(", ")}
                </p>
              ))}
              <div className="guest-actions">
                <button disabled={busy} onClick={() => setDraft(undefined)}>
                  Go back
                </button>
                <button
                  className="guest-primary"
                  disabled={busy}
                  onClick={() => save(draft, true)}
                >
                  Save separately
                </button>
              </div>
            </>
          )}
        </>
      ) : (
        guest && (
          <>
            <p>
              {guest.kind === "FAMILY" ? "Family" : "Individual"} ·{" "}
              {guest.invitedCount} invited · {guest.side.toLowerCase()} side
            </p>
            {guest.category && <p>{guest.category}</p>}
            {guest.contactName && <p>Contact · {guest.contactName}</p>}
            {guest.email && <p>{guest.email}</p>}
            {guest.phone && <p>{guest.phone}</p>}
            <h3>Invited ceremonies</h3>
            {guest.eventIds.length ? (
              events
                .filter((item) => guest.eventIds.includes(item.id))
                .map((item) => (
                  <p key={item.id}>
                    {item.name} · {item.localDate}
                  </p>
                ))
            ) : (
              <p>Choose a new ceremony for this guest.</p>
            )}
            {guest.notes && <p>{guest.notes}</p>}
            <div className="guest-actions">
              <button className="guest-primary" onClick={() => setMode("edit")}>
                Edit guest
              </button>
              <button onClick={() => setMode("delete")}>Remove guest</button>
              <Link
                href={
                  "/dashboard?section=invitations&q=" +
                  encodeURIComponent(guest.name)
                }
              >
                View invitations
              </Link>
            </div>
          </>
        )
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
