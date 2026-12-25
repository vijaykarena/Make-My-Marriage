import { useState, useRef, useEffect } from "react";
import { X } from "lucide-react";
import { displayDate } from "../wedding/utils";
import { types, type Ceremony, type EventInput, type Preview } from "./schema";
import { EventForm } from "./form";
import { timing, time, localParts } from "./time";
export type Draft = { event?: Ceremony; date: string; version: number };
type Props = {
  draft: Draft;
  accountId: string;
  weddingId: string;
  stale: boolean;
  close: () => void;
  saved: (date: string) => void;
};
export function EventDialog({
  draft,
  accountId,
  weddingId,
  stale,
  close,
  saved,
}: Props) {
  const { event, date, version } = draft;
  const modal = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<
    "details" | "edit" | "cancel" | "delete" | "review"
  >(event ? "details" : "edit");
  const [changes, setChanges] = useState<EventInput>();
  const [preview, setPreview] = useState<Preview>();
  const [expiry, setExpiry] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const key = useRef("");
  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const url =
    "/api/v1/weddings/" + weddingId + "/events" + (event ? "/" + event.id : "");
  const title = {
    details: event?.name,
    edit: event ? "Edit event" : "Add event",
    cancel: "Cancel event?",
    delete: "Delete event?",
    review: "Confirm reschedule",
  }[mode];
  function reset() {
    setError("");
    setExpiry(undefined);
    setMode(mode === "cancel" || mode === "delete" ? "details" : "edit");
  }
  async function send(body: object, confirm = false, check = false) {
    if (!key.current) key.current = crypto.randomUUID();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        url +
          (check ? "/deletion-preview" : mode === "cancel" ? "/cancel" : ""),
        {
          method:
            check || mode === "cancel" || !event
              ? "POST"
              : mode === "delete"
                ? "DELETE"
                : "PATCH",
          headers: {
            "Content-Type": "application/json",
            "X-Expected-Account-Id": accountId,
            "Idempotency-Key": key.current,
          },
          body: JSON.stringify(
            check
              ? {}
              : {
                  ...body,
                  expectedLifecycleVersion: version,
                  expectedRevision: event?.revision,
                  confirmImmediateExpiry: confirm || undefined,
                },
          ),
        },
      );
      const { data, error: failure } = await response.json();
      if (
        response.status === 401 ||
        response.status === 410 ||
        failure?.code === "ACCOUNT_CHANGED" ||
        response.status === 202
      ) {
        window.location.replace("/dashboard");
        return;
      }
      if (!response.ok) {
        if (failure.code === "CONFIRM_IMMEDIATE_EXPIRY")
          setExpiry(failure.details.newExpiresAt);
        else if (response.status === 409 || response.status === 404)
          setConflict(true);
        else setError("Check the event details and try again.");
        return;
      }
      if (check) {
        if (
          data.revision !== event?.revision ||
          data.lifecycleVersion !== version
        ) {
          setConflict(true);
          return;
        }
        setPreview(data);
        setMode("delete");
        return;
      }
      saved(data.localDate ?? date);
    } catch {
      setError(
        "Couldn’t reach the server. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  function save(input: EventInput) {
    setChanges(input);
    const end = (value?: string | null) => (value ? Date.parse(value) : null);
    if (
      event &&
      (Date.parse(event.startAt) !== Date.parse(input.startAt) ||
        end(event.endAt) !== end(input.endAt))
    ) {
      setMode("review");
      return;
    }
    void send(input);
  }
  const body =
    mode === "cancel"
      ? { confirm: true }
      : mode === "delete"
        ? { confirm: true, albumAction: "KEEP_AS_CUSTOM" }
        : changes!;
  return (
    <dialog
      ref={modal}
      className="event-dialog"
      aria-labelledby="event-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="event-row">
        <h2 id="event-title">{title}</h2>
        <button aria-label="Close" disabled={busy} onClick={close}>
          <X size={20} />
        </button>
      </div>
      {stale || conflict ? (
        <>
          <p role="alert">
            The schedule changed while this window was open. Close it and review
            the latest schedule before editing again.
          </p>
          <button onClick={close}>Return to schedule</button>
        </>
      ) : expiry ? (
        <>
          <p role="alert">
            This change moves expiry to {displayDate(expiry)} at {time(expiry)}{" "}
            IST. Everyone will lose access to the wedding immediately and the
            wedding will be marked for deletion.
          </p>
          <div className="event-actions">
            <button disabled={busy} onClick={reset}>
              Go back
            </button>
            <button
              disabled={busy}
              className="event-primary"
              onClick={() => send(body, true)}
            >
              Confirm and end access
            </button>
          </div>
        </>
      ) : mode === "edit" ? (
        <EventForm
          date={date}
          initial={changes ?? event}
          editing={!!event}
          save={save}
          busy={busy}
        />
      ) : mode === "details" && event ? (
        <>
          <p>
            {types[event.type]} · {event.status.toLowerCase()}
          </p>
          <h3>{displayDate(event.localDate)}</h3>
          <p>
            {timing(event)}
            {event.endAt &&
              localParts(event.endAt).date !== event.localDate &&
              " · Ends " + displayDate(event.endAt)}
          </p>
          <h3>{event.venueName}</h3>
          <p>{event.address}</p>
          {event.mapsUrl && (
            <a href={event.mapsUrl} target="_blank" rel="noopener noreferrer">
              Open map
            </a>
          )}
          {event.dressCode && (
            <>
              <h3>Dress code</h3>
              <p>{event.dressCode}</p>
            </>
          )}
          {event.description && (
            <>
              <h3>Notes</h3>
              <p>{event.description}</p>
            </>
          )}
          <div className="event-actions">
            {!event.cancelledAt && (
              <>
                <button
                  className="event-primary"
                  disabled={busy}
                  onClick={() => setMode("edit")}
                >
                  Edit event
                </button>
                <button disabled={busy} onClick={() => setMode("cancel")}>
                  Cancel event
                </button>
              </>
            )}
            <button disabled={busy} onClick={() => send({}, false, true)}>
              Delete event
            </button>
          </div>
        </>
      ) : (
        <>
          {mode === "review" && event && changes && (
            <>
              <h3>Current time</h3>
              <p>
                {displayDate(event.localDate)} · {timing(event)}
              </p>
              <h3>Updated time</h3>
              <p>
                {displayDate(changes.localDate)} · {time(changes.startAt)}
                {changes.endAt && " – " + time(changes.endAt)} IST
              </p>
            </>
          )}
          {mode === "cancel" && (
            <p>
              {event?.name} will stay in the cancelled list and leave the active
              schedule. Guests will stay on your list, and this ceremony will be
              removed from their selections.
            </p>
          )}
          {mode === "delete" && preview && (
            <p>
              Delete {event?.name} permanently? Its album will be kept as a
              custom album.{" "}
              {preview.affectedCounts.tasks > 0 &&
                "Linked tasks will stay on your checklist without this ceremony. "}
              {preview.affectedCounts.expenses > 0 &&
                "Linked expenses and payments will be kept without this ceremony. "}
              {preview.affectedCounts.guestUnits > 0 &&
                "Guests will stay on your list without this ceremony. "}
              {preview.wouldExpireNow
                ? "This change would end access immediately."
                : "Wedding access ends on " +
                  displayDate(preview.newExpiresAt) +
                  " at " +
                  time(preview.newExpiresAt) +
                  " IST."}
            </p>
          )}
          <div className="event-actions">
            <button disabled={busy} onClick={reset}>
              Go back
            </button>
            <button
              className="event-primary"
              disabled={busy}
              onClick={() => send(body)}
            >
              {mode === "review"
                ? "Confirm reschedule"
                : mode === "delete"
                  ? "Confirm deletion"
                  : "Confirm cancellation"}
            </button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
