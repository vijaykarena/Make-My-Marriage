"use client";

export { SessionProvider } from "next-auth/react";
import { signOut, useSession } from "next-auth/react";
import { useEffect, useState, type ReactNode } from "react";

import { Brand } from "@/app/header";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { initials } from "../utils";

// Bind each page to its own server read. App Router layouts can outlive a page.
export function WorkspaceSession({
  accountId,
  children,
}: {
  accountId: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { data, status, update } = useSession();
  const accountChanged = !!data?.user && data.user.id !== accountId;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [switching, setSwitching] = useState(false);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("mmm-sign-in");
    channel.onmessage = (event) => {
      if (event.data === accountId) return;
      // Discard the old page and its drafts. Only the server chooses the account.
      setSwitching(true);
      window.location.reload();
    };
    return () => channel.close();
  }, [accountId]);

  useEffect(() => {
    // Switching windows can change focus without changing tab visibility.
    async function checkAccount() {
      // NextAuth keeps stale data on null. Undefined means the check was skipped.
      if ((await update()) === null) {
        setSwitching(true);
        router.replace("/sign-in");
      }
    }
    window.addEventListener("focus", checkAccount);
    return () => window.removeEventListener("focus", checkAccount);
  }, [router, update]);

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/sign-in");
    if (accountChanged) router.refresh();
  }, [status, router, accountChanged, data?.user.id, accountId]);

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

  if (switching || !data?.user || accountChanged)
    return <p role="status">Checking your session…</p>;

  return (
    <div className="workspace" key={accountId}>
      <header className="ws-header">
        <Brand />
        {pathname.startsWith("/onboarding") && (
          <Link href="/welcome">Exit setup</Link>
        )}
        <span className="ws-avatar">{initials(data.user.name || "")}</span>
        <span className="ws-name">{data.user.name}</span>
        <button type="button" disabled={busy} onClick={logout}>
          {busy ? "Signing out…" : "Sign out"}
        </button>
      </header>
      {failed && <p role="alert">Couldn’t sign out. Please try again.</p>}
      {children}
    </div>
  );
}
