import type { ReactNode } from "react";
import Link from "next/link";
import { Brand } from "../header";
import "./account.css";
export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="account-shell">
      <aside>
        <div>
          <p>Make My Marriage</p>
          <h2>
            Every beautiful beginning <em>starts somewhere.</em>
          </h2>
          <span>Plan together. Celebrate beautifully.</span>
        </div>
      </aside>
      <div className="account-panel">
        <header>
          <Brand />
          <Link href="/">Back to home</Link>
        </header>
        <main>{children}</main>
        <footer>© Make My Marriage</footer>
      </div>
    </div>
  );
}
