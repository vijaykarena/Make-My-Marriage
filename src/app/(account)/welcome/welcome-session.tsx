"use client";

import { SessionProvider, signOut, useSession } from "next-auth/react";
import { useEffect, useState } from "react";

export function WelcomeSession() {
  return (
    <SessionProvider>
      <WelcomeDetails />
    </SessionProvider>
  );
}

function WelcomeDetails() {
  const { data, status } = useSession();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") window.location.replace("/sign-in");
  }, [status]);

  useEffect(() => {
    // A frozen history entry can miss the session provider's logout event.
    function restore(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  async function logout() {
    setBusy(true);
    setFailed(false);
    try {
      await signOut({ redirect: false });
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  if (!data?.user) return <p role="status">Checking your session…</p>;
  return (
    <div className="account-note">
      <h1>
        Welcome, <em>{data.user.name}</em>
      </h1>
      <p>
        You’re signed in as {data.user.email}. Wedding creation is coming soon.
      </p>
      {failed && <div role="alert">Couldn’t sign out. Please try again.</div>}
      <button className="primary" disabled={busy} onClick={logout}>
        {busy ? "Signing out…" : "Sign out"}
      </button>
    </div>
  );
}
