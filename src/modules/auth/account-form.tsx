"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { getSession, signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Check, Mail, Eye, EyeOff } from "lucide-react";
import { login as loginSchema, requests } from "./schema";
import {
  invitationHref,
  parseInvitationReference,
} from "@/modules/wedding/partner-invitations/navigation";

const screens = {
  register: [
    "Your forever",
    "starts here.",
    "We’ll email you a link to verify your address and set your password.",
    "Send verification link",
  ],
  "sign-in": [
    "Welcome",
    "back.",
    "Your beautiful journey continues here.",
    "Sign in",
  ],
  "forgot-password": [
    "Let’s get you",
    "back on track.",
    "Enter your email address to request a password reset link.",
    "Send reset link",
  ],
  "reset-password": [
    "A fresh",
    "start.",
    "Choose a new password for your account.",
    "Reset password",
  ],
  "verify-email": [
    "Set your",
    "password.",
    "Choose a password to verify your email and finish creating your account.",
    "Verify and create account",
  ],
  "resend-verification": [
    "One little",
    "step closer.",
    "Enter your email to request another verification link.",
    "Resend verification email",
  ],
};
type Mode = keyof typeof screens;

function PasswordField({ label, id }: { label: string; id: string }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <div className="password-wrap">
        <input
          required
          type={show ? "text" : "password"}
          name={id}
          id={id}
          maxLength={128}
          autoComplete={id === "password" ? "current-password" : "new-password"}
        />
        <button
          type="button"
          aria-label={(show ? "Hide " : "Show ") + label.toLowerCase()}
          onClick={() => setShow(!show)}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </div>
  );
}

function linkToken() {
  return new URLSearchParams(window.location.hash.slice(1)).get("token");
}

const fieldErrors: Record<string, string> = {
  token: "This link is incomplete. Request a new link.",
  email: "Enter a valid email address.",
  name: "Enter your name.",
  password:
    "Use 6 to 128 characters, including at least one non-space character.",
  newPassword:
    "Use 6 to 128 characters, including at least one non-space character.",
};
const credentialsError =
  "Check your email and password and make sure you’ve verified your email. If you’ve tried several times, wait 15 minutes.";
const requestErrors: Record<number, string> = {
  410: "This link has expired or has already been used.",
  429: "Too many attempts. Please try again in 15 minutes.",
  503: "Account services are unavailable. Please try again later.",
};
function formInput(
  step: Mode,
  form: FormData,
  email: string,
  password: FormDataEntryValue | null,
) {
  switch (step) {
    case "register":
      return { email, name: form.get("name") };
    case "verify-email":
      return { token: linkToken(), password };
    case "reset-password":
      return { token: linkToken(), newPassword: password };
    default:
      return { email };
  }
}
export function AccountForm({
  mode: step,
  invitationReference,
}: {
  mode: Mode;
  invitationReference?: string;
}) {
  const router = useRouter();
  const signInHref = invitationHref("/sign-in", invitationReference);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [email, setEmail] = useState("");
  const [head, accent, description, cta] = screens[step];
  const signup = step === "register",
    login = step === "sign-in",
    verify = step === "verify-email",
    reset = step === "reset-password";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData(event.currentTarget);
      const address = String(form.get("email") || "").trim();
      setEmail(address);
      if (login) {
        const credentials = loginSchema.safeParse({
          email: address,
          password: form.get("password"),
        });
        if (!credentials.success) {
          setError(
            credentials.error.issues[0].path[0] === "email"
              ? fieldErrors.email
              : "Enter a password that isn’t just spaces.",
          );
          return;
        }
        const result = await signIn("credentials", {
          ...credentials.data,
          redirect: false,
          callbackUrl: "/welcome",
        });
        if (result?.ok && !result.error) {
          // NextAuth's storage events can coalesce when two logins happen
          // in the same second. Notify open workspaces on every sign-in.
          const session = await getSession();
          if (session?.user && typeof BroadcastChannel !== "undefined") {
            const channel = new BroadcastChannel("mmm-sign-in");
            channel.postMessage(session.user.id);
            channel.close();
          }
          // The link may have changed while this sign-in form was open.
          const preview = await fetch("/api/v1/workspace-invitations/preview", {
            cache: "no-store",
            headers: invitationReference
              ? { "X-Invitation-Reference": invitationReference }
              : undefined,
          })
            .then(async (response) =>
              response.ok ? (await response.json()).data : null,
            )
            .catch(() => null);
          const reference = parseInvitationReference(preview?.reference);
          const canContinue =
            reference &&
            (invitationReference
              ? reference === invitationReference &&
                (preview.state === "ready" || preview.state === "mismatch")
              : preview.state === "ready");
          window.location.replace(
            canContinue
              ? invitationHref("/partner-invitation", reference)
              : "/welcome",
          );
          return;
        }
        setError(credentialsError);
        return;
      }
      const password = form.get("newPassword");
      if ((verify || reset) && password !== form.get("confirm")) {
        setError("Passwords do not match.");
        return;
      }
      const input = formInput(step, form, address, password);
      const action = verify ? "verify" : step;
      const parsed = requests[action].safeParse(input);
      if (!parsed.success) {
        const field = String(parsed.error.issues[0].path[0]);
        setError(fieldErrors[field] ?? "Check the form and try again.");
        return;
      }
      const result = await fetch("/api/v1/auth/" + action, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(invitationReference &&
            (signup || step === "resend-verification") && {
              "X-Invitation-Reference": invitationReference,
            }),
        },
        body: JSON.stringify(parsed.data),
      });
      if (!result.ok) {
        setError(
          requestErrors[result.status] ??
            "We couldn’t complete this request. Please try again later.",
        );
        return;
      }
      if (verify || reset)
        router.replace(
          verify
            ? invitationHref("/verify-email", invitationReference)
            : "/reset-password",
          {
            scroll: false,
          },
        );
      setDone(true);
    } catch {
      setError("Couldn’t connect. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  if (done) {
    const complete = verify || reset;
    return (
      <div className="account-note" role="status">
        <span className={complete ? "seal success" : "seal"}>
          {complete ? <Check /> : <Mail />}
        </span>
        <h1>
          {complete ? (
            <>
              You’re <em>all set!</em>
            </>
          ) : (
            <>
              Check your <em>inbox.</em>
            </>
          )}
        </h1>
        <p>
          {verify
            ? "Your email has been verified."
            : reset
              ? "Your password has been updated. Sign in with your new password."
              : step === "forgot-password"
                ? "If a verified account exists for this email, we’ll send a reset link. It expires in 30 minutes."
                : "If your account needs verification, we’ll send a link to " +
                  email +
                  ". Open it within 24 hours."}
        </p>
        {signup && invitationReference && (
          <p>
            After verifying your email, sign in to return to your invitation. If
            you switch devices, reopen the original invitation link.
          </p>
        )}
        {complete ? (
          <Link className="primary" href={signInHref}>
            Continue to sign in
          </Link>
        ) : (
          <>
            {step !== "forgot-password" && (
              <Link
                className="primary"
                href={invitationHref(
                  "/resend-verification",
                  invitationReference,
                )}
              >
                Resend verification email
              </Link>
            )}
            <Link href={signInHref}>Back to sign in</Link>
          </>
        )}
      </div>
    );
  }
  return (
    <div>
      <h1>
        {head} <em>{accent}</em>
      </h1>
      <p>{description}</p>
      {invitationReference && (login || signup) && (
        <p>Use the email address that received your partner invitation.</p>
      )}
      <form method="post" onSubmit={submit}>
        {signup && (
          <label>
            Full name
            <input name="name" required autoComplete="name" maxLength={120} />
          </label>
        )}
        {!verify && !reset && (
          <label>
            Email address
            <input
              required
              type="email"
              name="email"
              defaultValue={email}
              maxLength={254}
              autoComplete="email"
            />
          </label>
        )}
        {login && (
          <>
            <PasswordField id="password" label="Password" />
            <Link className="forgot" href="/forgot-password">
              Forgot password?
            </Link>
          </>
        )}
        {(verify || reset) && (
          <>
            <PasswordField
              id="newPassword"
              label={verify ? "Password" : "New password"}
            />
            <small>{fieldErrors.password}</small>
            <PasswordField id="confirm" label="Confirm password" />
          </>
        )}
        {error && <div role="alert">{error}</div>}
        <button className="primary" type="submit" disabled={busy}>
          {busy ? "Please wait…" : cta}
        </button>
      </form>
      <div className="switch-account">
        {login ? (
          <>
            New to Make My Marriage?{" "}
            <Link href={invitationHref("/register", invitationReference)}>
              Create an account
            </Link>
          </>
        ) : (
          <>
            {signup ? "Already have an account? " : ""}
            <Link href={signInHref}>
              {signup ? "Sign in" : "Back to sign in"}
            </Link>
          </>
        )}
        {((login && error === credentialsError) || verify) && (
          <Link
            href={invitationHref("/resend-verification", invitationReference)}
          >
            Request a verification link
          </Link>
        )}
        {reset && <Link href="/forgot-password">Request a new reset link</Link>}
      </div>
    </div>
  );
}
