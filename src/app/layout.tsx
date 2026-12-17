import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";

const inter = localFont({
  src: "./fonts/inter-normal.woff2",
  weight: "100 900",
  variable: "--inter",
});
const cormorant = localFont({
  src: [
    {
      path: "./fonts/cormorant-garamond-normal.woff2",
      weight: "300 700",
      style: "normal",
    },
    {
      path: "./fonts/cormorant-garamond-italic.woff2",
      weight: "300 700",
      style: "italic",
    },
  ],
  variable: "--cormorant",
});

export const metadata: Metadata = {
  title: "Make My Marriage | Indian Wedding Planner",
  description:
    "Explore a free wedding planner for Indian couples and their families. Bring ceremonies, tasks, guests and expenses together in one shared space.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // Extensions can inject attributes on <html> before hydration.
    <html
      lang="en"
      className={inter.variable + " " + cormorant.variable}
      suppressHydrationWarning
    >
      <body>{children}</body>
    </html>
  );
}
