"use client";
import { useEffect, useRef, useState } from "react";
import { InvitationDetails, ResponseForm } from "./response";
import type { GuestView } from "./service";
import type { Answer } from "./schema";

export function GuestInvitationPage() {
  const [data, setData] = useState<GuestView>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const ref = useRef("");
  const formKey = useRef("");
  const sequence = useRef(0);
  useEffect(() => {
    let active = true;
    const token = new URLSearchParams(location.hash.slice(1)).get("token");
    ref.current = new URLSearchParams(location.search).get("invite") ?? "";
    async function load(secret?: string) {
      const version = ++sequence.current;
      try {
        const response = await fetch(
          "/api/v1/guest/" + (secret ? "exchange" : "invitation"),
          secret
            ? {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token: secret }),
              }
            : {
                headers: { "X-Guest-Reference": ref.current },
                cache: "no-store",
              },
        );
        if (!active || version !== sequence.current) return;
        if (
          [401, 403, 404, 410].includes(response.status) ||
          (secret && response.status === 422)
        ) {
          setData(undefined);
          setUnavailable(true);
          setRefreshFailed(false);
          return;
        }
        if (!response.ok) throw Error();
        const result = await response.json();
        if (!active || version !== sequence.current) return;
        if (secret) {
          ref.current = result.data.reference;
          history.replaceState(
            null,
            "",
            "/guest-invitation?invite=" + ref.current,
          );
        }
        setData(result.data);
        setUnavailable(false);
        setRefreshFailed(false);
      } catch {
        if (active && version === sequence.current) {
          setRefreshFailed(true);
        }
      }
    }
    function refresh() {
      if (ref.current) void load();
    }
    void load(token ?? undefined);
    window.addEventListener("focus", refresh);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 30000);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  async function send(answers?: Answer[]) {
    setBusy(true);
    setError("");
    try {
      if (!formKey.current) formKey.current = crypto.randomUUID();
      const response = await fetch(
        "/api/v1/guest/" + (answers ? "rsvp" : "logout"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Guest-Reference": ref.current,
            "Idempotency-Key": formKey.current,
          },
          body: JSON.stringify(
            answers
              ? {
                  answers,
                  expectedInvitationRevision: data?.invitationRevision,
                  confirmed: true,
                }
              : {},
          ),
        },
      );
      if (response.status === 204 || response.status === 410) {
        sequence.current++;
        setData(undefined);
        setUnavailable(true);
        setRefreshFailed(false);
        ref.current = "";
        history.replaceState(null, "", "/guest-invitation");
        return;
      }
      const result = await response.json();
      if (response.status === 409 || result.error?.code === "DEADLINE_PASSED") {
        window.location.reload();
        return;
      }
      if (!response.ok) throw Error();
      sequence.current++;
      setRefreshFailed(false);
      setData(result.data);
    } catch {
      setError(
        "Couldn’t save your response. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="rsvp-page">
      <div className="rsvp-paper">
        <p className="rsvp-brand">Make My Marriage</p>
        <h1>Wedding invitation</h1>
        {refreshFailed && data && (
          <p role="status">
            Couldn’t refresh this invitation. Your answers are still here.
          </p>
        )}
        {unavailable ? (
          <p>This invitation is unavailable. Ask the hosts for a fresh link.</p>
        ) : !data && refreshFailed ? (
          <button onClick={() => window.location.reload()}>
            Retry opening invitation
          </button>
        ) : !data ? (
          <p role="status">Opening your invitation…</p>
        ) : (
          <>
            <InvitationDetails data={data} />
            {data.rsvpState === "SUBMITTED" ? (
              <p role="status">
                Your RSVP has been recorded. Contact the hosts for changes.
              </p>
            ) : data.canSubmit ? (
              <ResponseForm
                key={data.invitationRevision}
                events={data.events}
                limit={data.invitedCount}
                responses={data.answers}
                busy={busy}
                save={(answers) => send(answers)}
              />
            ) : (
              data.events.length > 0 && (
                <p>
                  The RSVP deadline has passed. Contact the hosts to respond.
                </p>
              )
            )}
            <button disabled={busy} onClick={() => send()}>
              Close invitation
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </main>
  );
}
