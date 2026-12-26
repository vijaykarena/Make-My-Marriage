import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { localParts } from "../events/time";
import { weddingDates } from "../wedding/utils";
import { InvitationDetails, ResponseForm } from "./response";
import type { GuestView, InvitationView } from "./service";
import type { GuestView as Guest } from "../guests/service";
import type { BulkItem } from "../guests/schema";

type Props = {
  weddingId: string;
  accountId: string;
  selected: Guest[];
  mail: boolean;
  close: () => void;
};
const errors: Record<string, string> = {
  EMAIL_REQUIRED: "Add an email address to this guest or copy a link.",
  EMAIL_DISABLED: "Email is unavailable. Copy a link to share manually.",
  EMAIL_PENDING: "An email is already queued.",
  INVITATION_CHANGED:
    "The invitation changed. Close this window and review the latest details.",
  STALE_REVISION:
    "The invitation changed. Close this window and review the latest details.",
  DEADLINE_AFTER_EXPIRY: "Choose a deadline before the wedding expires.",
  DEADLINE_PASSED: "The RSVP deadline has passed.",
  INVITATION_REVOKED: "Restore this invitation before sharing it.",
  NO_EVENTS: "Select an active ceremony in Guests first.",
  RSVP_ALREADY_SUBMITTED: "This guest has already responded.",
  INVALID_ANSWERS: "Check the invited ceremonies and headcounts.",
  RATE_LIMITED: "Too many emails. Try again later.",
};
export function InvitationDialog({
  weddingId,
  accountId,
  selected,
  mail,
  close,
}: Props) {
  const guest = selected.length === 1 ? selected[0] : undefined;
  const dialog = useRef<HTMLDialogElement>(null);
  const [invite, setInvite] = useState<InvitationView>();
  const [preview, setPreview] = useState<GuestView>();
  const [link, setLink] = useState("");
  const [action, setAction] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<BulkItem[]>([]);
  const [mode, setMode] = useState<"details" | "response" | "preview">(
    "details",
  );
  const root = "/api/v1/weddings/" + weddingId + "/invitations";
  const path = root + "/" + guest?.invitationId;
  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  useEffect(() => {
    if (!guest) return;
    const controller = new AbortController();
    async function load() {
      try {
        const [details, view] = await Promise.all(
          [path, path + "/preview"].map((url) =>
            fetch(url, { signal: controller.signal, cache: "no-store" }),
          ),
        );
        if (!details.ok || !view.ok) throw Error();
        const [info, data] = await Promise.all([details.json(), view.json()]);
        if (info.data.invitationRevision !== data.data.invitationRevision)
          throw Error();
        setInvite(info.data);
        setPreview(data.data);
      } catch {
        if (!controller.signal.aborted)
          setError("This invitation changed. Close this window and try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [guest, path]);
  const retry = useRef<{ request: string; key: string } | null>(null);
  async function send(suffix: string, body: object = {}, method = "POST") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = JSON.stringify(body);
      const request = method + suffix + payload;
      if (retry.current?.request !== request)
        retry.current = { request, key: crypto.randomUUID() };
      const response = await fetch((guest ? path : root) + suffix, {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-Expected-Account-Id": accountId,
          "Idempotency-Key": retry.current.key,
        },
        body: payload,
      });
      const result = await response.json();
      if (response.status === 401 || result.error?.code === "ACCOUNT_CHANGED") {
        window.location.replace("/dashboard");
        return;
      }
      if (!response.ok) {
        setError(
          errors[result.error.code] ??
            "Couldn’t update this invitation. Try again.",
        );
        return;
      }
      retry.current = null;
      setAction("");
      if (!guest) {
        setResults(result.data.items);
        return;
      }
      if (response.status === 202) {
        close();
        return;
      }
      if (result.data.link) {
        setLink(result.data.link);
        if (result.data.invitation) setInvite(result.data.invitation);
        try {
          await navigator.clipboard.writeText(result.data.link);
          setNotice("Link copied.");
        } catch {
          setNotice("Select and copy the link below.");
        }
        return;
      }
      if (suffix === "/revoke") {
        setLink("");
        setInvite(result.data);
        setNotice("Link revoked.");
        return;
      }
      close();
    } catch {
      setError("Couldn’t reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const pending = invite?.rsvpState === "PENDING";
  const canSend =
    !!guest?.email &&
    mail &&
    !invite?.revokedAt &&
    !!invite?.invitedEventIds.length;
  const rev = { expectedInvitationRevision: invite?.invitationRevision };
  const title = guest?.name ?? selected.length + " invitations";
  return (
    <dialog
      className="guest-dialog invitation-dialog"
      ref={dialog}
      aria-labelledby="invitation-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="guest-row">
        <h2 id="invitation-title">{title}</h2>
        <button disabled={busy} aria-label="Close" onClick={close}>
          <X size={20} />
        </button>
      </div>
      {!guest ? (
        <>
          <p>
            Only guests with email addresses can receive emails. Reminders go to
            guests with a pending RSVP.
          </p>
          {results.length ? (
            results.map((item) => (
              <p key={item.index}>
                {selected[item.index].name} ·{" "}
                {item.status === "SUCCEEDED"
                  ? "Queued"
                  : (errors[item.code ?? ""] ?? "Skipped")}
              </p>
            ))
          ) : (
            <div className="guest-actions">
              <button
                disabled={busy || !mail}
                onClick={() =>
                  send("/bulk-send", {
                    ids: selected.map((item) => item.invitationId),
                    mode: "SEND",
                  })
                }
              >
                Send invitations
              </button>
              <button
                disabled={busy || !mail}
                onClick={() =>
                  send("/bulk-send", {
                    ids: selected.map((item) => item.invitationId),
                    mode: "REMIND",
                  })
                }
              >
                Send reminders
              </button>
            </div>
          )}
        </>
      ) : invite && preview ? (
        <>
          {mode !== "details" && (
            <button disabled={busy} onClick={() => setMode("details")}>
              Back to invitation
            </button>
          )}
          {mode === "preview" ? (
            <InvitationDetails data={preview} />
          ) : mode === "response" ? (
            <ResponseForm
              member={invite}
              events={preview.events}
              limit={preview.invitedCount}
              responses={preview.answers}
              busy={busy}
              save={(answers, reason) =>
                send("/correct-rsvp", {
                  ...rev,
                  answers,
                  reason,
                  confirmFinalSubmission: pending || undefined,
                })
              }
            />
          ) : (
            <>
              <p>
                {invite.invitedCountSnapshot} invited ·{" "}
                {pending ? "RSVP pending" : "RSVP submitted"} ·{" "}
                {invite.revokedAt
                  ? "Link revoked"
                  : invite.emailState === "NOT_SENT"
                    ? "Email not sent"
                    : invite.emailState === "ACCEPTED"
                      ? "Email accepted by provider"
                      : "Email " + invite.emailState.toLowerCase()}
              </p>
              {preview.events.map((event) => {
                const answer = invite.responses.find(
                  (row) => row.eventId === event.id && !row.inactiveAt,
                );
                return (
                  <div className="guest-row" key={event.id}>
                    <strong>{event.name}</strong>
                    <span>
                      {!answer
                        ? "Pending"
                        : answer.decision === "DECLINED"
                          ? "Declined"
                          : answer.attendeeCount + " attending"}
                    </span>
                  </div>
                );
              })}
              {invite.lastCorrectedAt && (
                <p>
                  Last updated by a member ·{" "}
                  {new Date(invite.lastCorrectedAt).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}{" "}
                  IST
                </p>
              )}
              {!preview.events.length && (
                <p>
                  Choose a ceremony in Guests before sharing this invitation.
                </p>
              )}
              <div className="guest-actions">
                <button onClick={() => setMode("preview")}>
                  Preview invitation
                </button>
                <button
                  disabled={!preview.events.length}
                  onClick={() => setMode("response")}
                >
                  {pending ? "Record RSVP" : "Correct RSVP"}
                </button>
              </div>
              {pending && (
                <form
                  className="guest-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const day = String(
                      new FormData(e.currentTarget).get("date") ?? "",
                    );
                    send(
                      "",
                      {
                        ...rev,
                        rsvpDeadlineAt: day
                          ? weddingDates(day).finalEventEndAt.toISOString()
                          : null,
                      },
                      "PATCH",
                    );
                  }}
                >
                  <label>
                    RSVP deadline
                    <input
                      name="date"
                      type="date"
                      max={localParts(preview.expiresAt).date}
                      defaultValue={
                        invite.rsvpDeadlineAt
                          ? localParts(invite.rsvpDeadlineAt).date
                          : ""
                      }
                    />
                  </label>
                  <button disabled={busy}>Save deadline</button>
                </form>
              )}
              {action ? (
                <>
                  <p>
                    {action === "restore"
                      ? "Restore access with a new link?"
                      : action === "rotate"
                        ? "Replace this link? The old link stops working."
                        : "Revoke access? Guests using this link will lose access."}
                  </p>
                  <div className="guest-actions">
                    <button disabled={busy} onClick={() => setAction("")}>
                      Go back
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => send("/" + action, { confirm: true })}
                    >
                      Confirm {action}
                    </button>
                  </div>
                </>
              ) : (
                <div className="guest-actions">
                  {invite.revokedAt ? (
                    <button onClick={() => setAction("restore")}>
                      Restore link
                    </button>
                  ) : (
                    <>
                      <button
                        className="guest-primary"
                        disabled={busy || !preview.events.length}
                        onClick={() => send("/copy-link")}
                      >
                        Copy link
                      </button>
                      {invite.tokenVersion > 0 && (
                        <>
                          <button
                            disabled={busy}
                            onClick={() => setAction("rotate")}
                          >
                            Replace link
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => setAction("revoke")}
                          >
                            Revoke link
                          </button>
                        </>
                      )}
                      {canSend && (
                        <>
                          <button
                            disabled={busy}
                            onClick={() =>
                              send(
                                invite.emailState === "NOT_SENT"
                                  ? "/send"
                                  : "/resend",
                              )
                            }
                          >
                            {invite.emailState === "NOT_SENT"
                              ? "Send email"
                              : "Resend email"}
                          </button>
                          {pending && (
                            <button
                              disabled={busy}
                              onClick={() => send("/remind")}
                            >
                              Send reminder
                            </button>
                          )}
                        </>
                      )}
                    </>
                  )}
                </div>
              )}
              {link && (
                <label>
                  Private link
                  <input
                    readOnly
                    value={link}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
              )}
            </>
          )}
        </>
      ) : (
        !error && <p>Opening invitation…</p>
      )}
      {!mail && <p>Email is unavailable. Share links manually.</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
