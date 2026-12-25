"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  useTransition,
  type FormEvent,
  type Dispatch,
  type SetStateAction,
} from "react";
import { initials } from "../utils";

type Invitation = {
  id: string;
  targetEmail: string;
  expiresAt: string;
  emailState: string;
  linkVersion: number;
};
export type PartnerAccess = {
  admins: { id: string; name: string }[];
  invitation: Invitation | null;
  emailEnabled: boolean;
};
type Share = { id: string; link: string; version: number } | null;
type Identity = { accountId: string; weddingId: string };
type Action = "create" | "resend" | "copy-link" | "revoke";
const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});
const emailStatus: Record<string, string> = {
  QUEUED: "Email queued.",
  SENDING: "Sending email…",
  ACCEPTED: "Brevo accepted the email for delivery.",
  DELIVERED: "Email delivered.",
  FAILED: "Email could not be sent. You can resend or copy a new link.",
  UNKNOWN: "Email delivery could not be confirmed.",
  SUPPRESSED: "Email was not sent.",
  NOT_SENT: "Share the link directly with your partner.",
};
const actionErrors: Record<string, string> = {
  SELF_INVITATION: "Enter your partner’s email address.",
  EMAIL_DISABLED:
    "Email is unavailable. Refresh the page to create a shareable link.",
  RATE_LIMITED: "Too many attempts. Try again later.",
  PARTNER_INVITE_PENDING: "A partner invitation is already pending.",
  INVITE_NOT_PENDING: "This invitation is no longer pending.",
  ADMIN_SLOTS_FULL: "This wedding already has two administrators.",
  INVALID_INPUT: "Check your partner’s email and try again.",
};

export function PartnerSection({
  access,
  ...identity
}: Identity & { access: PartnerAccess | null }) {
  // Keep the link in memory across dashboard tabs, even when the controls are hidden.
  const [share, setShare] = useState<Share>(null);
  if (!access) return null;
  return (
    <PartnerControls
      {...identity}
      {...access}
      share={share}
      setShare={setShare}
    />
  );
}

function PartnerControls({
  accountId,
  weddingId,
  admins,
  invitation,
  emailEnabled,
  share,
  setShare,
}: Identity &
  PartnerAccess & { share: Share; setShare: Dispatch<SetStateAction<Share>> }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [working, setWorking] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    id: string;
    action: "copy-link" | "revoke";
  } | null>(null);
  const confirm =
    confirmation?.id === invitation?.id ? confirmation?.action : null;
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const queued =
    invitation?.emailState === "QUEUED" || invitation?.emailState === "SENDING";
  const [resends, setResends] = useState(0);

  useEffect(() => {
    const refresh = () => router.refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [router]);

  useEffect(() => {
    if (!queued) return;
    const interval = window.setInterval(() => router.refresh(), 2500);
    const timeout = window.setTimeout(
      () => window.clearInterval(interval),
      15000,
    );
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
  }, [invitation?.id, queued, resends, router]);

  async function copyUrl(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setNotice("Link copied.");
    } catch {
      setNotice("Select the link below to copy it.");
    }
  }

  async function submit(action: Action, body: object) {
    setError("");
    setNotice("");
    setWorking(true);
    const base = "/api/v1/weddings/" + weddingId + "/partner-invitations";
    const path =
      action === "create"
        ? base
        : base +
          "/" +
          invitation?.id +
          (action === "revoke" ? "" : "/" + action);
    try {
      const response = await fetch(path, {
        method: action === "revoke" ? "DELETE" : "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
          "X-Expected-Account-Id": accountId,
        },
        body: JSON.stringify(body),
      });
      const result = response.status === 204 ? null : await response.json();
      if (!response.ok) {
        const code = result?.error?.code;
        if (response.status === 401 || code === "ACCOUNT_CHANGED") {
          window.location.reload();
          return;
        }
        setError(
          actionErrors[code] ?? "Couldn’t update the invitation. Try again.",
        );
      } else {
        if (action === "revoke") {
          setShare(null);
          setNotice("Invitation revoked.");
        } else if (result.data.link) {
          const updated = result.data.invitation ?? invitation;
          setShare({
            id: updated.id,
            link: result.data.link,
            version: result.data.linkVersion ?? updated.linkVersion,
          });
          if (action === "copy-link") await copyUrl(result.data.link);
          else setNotice("Invitation link created.");
        } else {
          if (action === "resend") setResends((count) => count + 1);
          setNotice("Email requested.");
        }
        setConfirmation(null);
      }
    } catch {
      setError(
        "Couldn’t confirm the update. Check the invitation status before retrying.",
      );
    } finally {
      startRefresh(() => router.refresh());
      setWorking(false);
    }
  }

  function sendInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetEmail = new FormData(event.currentTarget).get("targetEmail");
    void submit("create", { targetEmail, sendEmail: emailEnabled });
  }

  const busy = working || refreshing;
  const title = admins.length
    ? "Wedding administrators"
    : invitation
      ? "Partner invitation"
      : "Plan together";
  return (
    <section className="ws-partner" aria-labelledby="partner-heading">
      <div className="ws-partner-title">
        <h2 id="partner-heading">{title}</h2>
        {invitation && <span className="ws-partner-pending">Pending</span>}
      </div>
      {admins.length > 0 ? (
        <>
          <p>
            You and your partner share equal administrator access to this
            wedding.
          </p>
          <ul className="ws-partner-members">
            {admins.map((admin) => (
              <li key={admin.id}>
                <span className="ws-avatar" aria-hidden="true">
                  {initials(admin.name)}
                </span>
                <strong>
                  {admin.name}
                  {admin.id === accountId ? " (you)" : ""}
                </strong>
                <span className="ws-partner-role">Administrator</span>
              </li>
            ))}
          </ul>
        </>
      ) : invitation ? (
        <>
          <div className="ws-partner-recipient">
            <span className="ws-avatar" aria-hidden="true">
              {initials(invitation.targetEmail)}
            </span>
            <div>
              <strong>{invitation.targetEmail}</strong>
              <p>
                Invitation expires{" "}
                {dateFormat.format(new Date(invitation.expiresAt))}
              </p>
            </div>
          </div>
          <p className="ws-partner-status" role="status">
            {emailStatus[invitation.emailState]}
          </p>
          {!confirm && (
            <div className="ws-partner-actions">
              {emailEnabled && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void submit("resend", { sendEmail: true })}
                >
                  Resend email
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  setConfirmation({ id: invitation.id, action: "copy-link" })
                }
              >
                Copy new link
              </button>
              <button
                type="button"
                className="ws-partner-danger"
                disabled={busy}
                onClick={() =>
                  setConfirmation({ id: invitation.id, action: "revoke" })
                }
              >
                Revoke invitation
              </button>
            </div>
          )}
          {confirm && (
            <div className="ws-partner-confirm">
              <h3>
                {confirm === "revoke"
                  ? "Revoke this invitation?"
                  : "Create a new link?"}
              </h3>
              <p>
                {confirm === "revoke"
                  ? "Your partner will need a fresh invitation to join."
                  : "Creating a new link will immediately disable the previous link."}
              </p>
              <div className="ws-partner-actions">
                <button
                  type="button"
                  autoFocus
                  disabled={busy}
                  onClick={() => setConfirmation(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="ws-partner-primary"
                  disabled={busy}
                  onClick={() =>
                    void submit(
                      confirm,
                      confirm === "revoke"
                        ? { confirm: true }
                        : { confirmRotation: true },
                    )
                  }
                >
                  {confirm === "revoke"
                    ? "Confirm revocation"
                    : "Create and copy"}
                </button>
              </div>
            </div>
          )}
          {share &&
            share.id === invitation.id &&
            share.version === invitation.linkVersion && (
              <div className="ws-partner-share">
                <label htmlFor="partner-link">Invitation link</label>
                <div className="ws-partner-actions">
                  <input
                    id="partner-link"
                    type="text"
                    readOnly
                    value={share.link}
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void copyUrl(share.link)}
                  >
                    Copy link
                  </button>
                </div>
              </div>
            )}
        </>
      ) : (
        <>
          <p>
            Invite your partner to plan together with equal administrator
            access.
          </p>
          <form onSubmit={sendInvitation} className="ws-partner-form">
            <label htmlFor="partner-email">Partner’s email (required)</label>
            <div className="ws-partner-actions">
              <input
                id="partner-email"
                name="targetEmail"
                type="email"
                autoComplete="off"
                placeholder="partner@example.com"
                required
                maxLength={254}
                aria-describedby="partner-email-hint"
              />
              <button
                type="submit"
                className="ws-partner-primary"
                disabled={busy}
              >
                {emailEnabled ? "Send invitation" : "Create invitation link"}
              </button>
            </div>
            <p id="partner-email-hint">
              Only a verified account using this email can accept. You can
              invite your partner later.
            </p>
          </form>
        </>
      )}
      {notice && (
        <p role="status" className="ws-partner-status">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="ws-partner-error">
          {error}
        </p>
      )}
    </section>
  );
}
