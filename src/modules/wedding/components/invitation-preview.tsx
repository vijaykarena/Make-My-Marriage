"use client";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { useEffect, useState } from "react";
import { invitationHref } from "../partner-invitations/navigation";

type View =
  | {
      state: "signed-out";
      weddingTitle: string;
      expiresAt: string;
      reference: string;
    }
  | {
      state: "ready";
      weddingTitle: string;
      expiresAt: string;
      accountId: string;
      reference: string;
    }
  | { state: "mismatch"; email: string; reference: string }
  | { state: "loading" | "unavailable" | "error" | "already-member" };

const previewUrl = "/api/v1/workspace-invitations/preview";
const date = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

export function InvitationPreview({
  initialReference,
}: {
  initialReference?: string;
}) {
  const [view, setView] = useState<View>({ state: "loading" });
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState("");

  useEffect(() => {
    let controller: AbortController;
    let reference = initialReference;
    async function load() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      const fragment = window.location.hash;
      try {
        if (fragment) {
          const token = new URLSearchParams(fragment.slice(1)).get("token");
          const exchange = await fetch(previewUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token }),
            signal,
          });
          if (signal.aborted) return;
          if (!exchange.ok) {
            if (exchange.status === 404 || exchange.status === 410)
              window.history.replaceState(null, "", window.location.pathname);
            setView({
              state:
                exchange.status === 404 || exchange.status === 410
                  ? "unavailable"
                  : "error",
            });
            return;
          }
          const { data } = await exchange.json();
          if (signal.aborted) return;
          reference = data.reference;
          window.history.replaceState(
            null,
            "",
            invitationHref(window.location.pathname, reference),
          );
        }
        const response = await fetch(previewUrl, {
          cache: "no-store",
          headers: reference
            ? { "X-Invitation-Reference": reference }
            : undefined,
          signal,
        });
        if (!response.ok) {
          setView({
            state:
              response.status === 404 || response.status === 410
                ? "unavailable"
                : "error",
          });
          return;
        }
        const { data } = await response.json();
        if (!signal.aborted) setView(data);
      } catch {
        if (!signal.aborted) setView({ state: "error" });
      }
    }
    void load();
    function recheck() {
      setView({ state: "loading" });
      void load();
    }
    window.addEventListener("hashchange", recheck);
    window.addEventListener("focus", recheck);
    return () => {
      controller?.abort();
      window.removeEventListener("hashchange", recheck);
      window.removeEventListener("focus", recheck);
    };
  }, [initialReference]);

  async function switchAccount() {
    const reference = "reference" in view ? view.reference : initialReference;
    setSwitching(true);
    setSwitchError(false);
    try {
      await signOut({ redirect: false });
      window.location.replace(invitationHref("/sign-in", reference));
    } catch {
      setSwitchError(true);
      setSwitching(false);
    }
  }

  async function accept() {
    if (view.state !== "ready" || accepting) return;
    setAccepting(true);
    setAcceptError("");
    try {
      const response = await fetch("/api/v1/workspace-invitations/accept", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Expected-Account-Id": view.accountId,
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({ reference: view.reference }),
      });
      if (response.ok) {
        window.location.replace("/dashboard");
        return;
      }
      const { error } = await response.json();
      if (error?.code === "ACTIVE_MEMBERSHIP_EXISTS") {
        setView({ state: "already-member" });
      } else if (
        response.status === 404 ||
        response.status === 410 ||
        error?.code === "ADMIN_SLOTS_FULL"
      ) {
        setView({ state: "unavailable" });
      } else if (
        error?.code === "ACCOUNT_CHANGED" ||
        error?.code === "EMAIL_MISMATCH" ||
        response.status === 401
      ) {
        window.location.reload();
      } else if (error?.code === "INVITATION_CHANGED") {
        setView({ state: "unavailable" });
      } else {
        setAcceptError(
          response.status === 429
            ? "Too many attempts. Try again in a few minutes."
            : "Couldn’t accept the invitation. Try again.",
        );
      }
    } catch {
      setAcceptError("Couldn’t confirm acceptance. Try again.");
    } finally {
      setAccepting(false);
    }
  }

  return (
    <section className="partner-letter" aria-label="Partner invitation">
      {view.state === "loading" && (
        <p role="status">Checking your invitation…</p>
      )}
      {view.state === "unavailable" && (
        <>
          <h1>This invitation is unavailable</h1>
          <p>
            This link may have expired, been revoked, or already been used. Ask
            your partner to send you a fresh invitation link.
          </p>
        </>
      )}
      {view.state === "error" && (
        <>
          <h1>We couldn’t check this invitation</h1>
          <p>Try again in a moment, or reopen the original link.</p>
          <button
            className="partner-primary"
            type="button"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </>
      )}
      {view.state === "already-member" && (
        <>
          <h1>Unable to join this wedding</h1>
          <p>
            This account already belongs to another wedding. Each account can
            join one wedding.
          </p>
          <div className="partner-letter-actions">
            <Link className="partner-primary" href="/dashboard">
              Return to my wedding
            </Link>
            <button
              type="button"
              disabled={switching}
              onClick={() => void switchAccount()}
            >
              {switching ? "Signing out…" : "Switch account"}
            </button>
          </div>
          {switchError && (
            <p role="alert">Couldn’t sign out. Please try again.</p>
          )}
        </>
      )}
      {view.state === "mismatch" && (
        <>
          <h1>Use your invited account</h1>
          <p>
            Currently signed in as <strong>{view.email}</strong>
          </p>
          <p>
            This invitation is for a different email address. Switch to the
            account that received it to continue.
          </p>
          <button
            className="partner-primary"
            type="button"
            disabled={switching}
            onClick={() => void switchAccount()}
          >
            {switching ? "Signing out…" : "Switch account"}
          </button>
          {switchError && (
            <p role="alert">Couldn’t sign out. Please try again.</p>
          )}
        </>
      )}
      {(view.state === "signed-out" || view.state === "ready") && (
        <>
          <p className="partner-letter-label">Partner invitation</p>
          <h1>{view.weddingTitle}</h1>
          <p>Invitation expires {date.format(new Date(view.expiresAt))}</p>
          {view.state === "signed-out" ? (
            <>
              <p>Use the email address that received the invitation.</p>
              <div className="partner-letter-actions">
                <Link
                  className="partner-primary"
                  href={invitationHref("/sign-in", view.reference)}
                  prefetch={false}
                >
                  Sign in to continue
                </Link>
                <Link
                  href={invitationHref("/register", view.reference)}
                  prefetch={false}
                >
                  Create account
                </Link>
              </div>
            </>
          ) : (
            <>
              <p>
                Join as an equal administrator and manage your shared wedding
                together.
              </p>
              <button
                className="partner-primary"
                type="button"
                disabled={accepting}
                onClick={() => void accept()}
              >
                {accepting ? "Joining wedding…" : "Accept invitation"}
              </button>
              {acceptError && <p role="alert">{acceptError}</p>}
            </>
          )}
        </>
      )}
      {view.state !== "loading" && (
        <Link className="partner-back" href="/">
          Back to home
        </Link>
      )}
    </section>
  );
}
