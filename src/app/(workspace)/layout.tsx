import type { ReactNode } from "react";
import { SessionProvider } from "@/modules/wedding/components/workspace-session";
import "./workspace.css";
export const metadata = { robots: { index: false, follow: false } };
export default function Layout({ children }: { children: ReactNode }) {
  return <SessionProvider>{children}</SessionProvider>;
}
