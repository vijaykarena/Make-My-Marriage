"use client";

import { ArrowUpRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { SessionProvider, useSession } from "next-auth/react";
import { useEffect, useRef, useState } from "react";

const links = [
  ["Features", "#features"],
  ["How It Works", "#how-it-works"],
  ["Wedding Websites", "#wedding-websites"],
  ["FAQ", "#faq"],
];

export function Brand() {
  return (
    <Link className="brand" href="/#home">
      <svg
        viewBox="0 0 52 44"
        aria-hidden="true"
        width="44"
        height="38"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      >
        <path d="M26 36Q10 23 26 5Q42 23 26 36ZM26 36C13 35 7 26 8 12Q17 14 20 21M26 36C39 35 45 26 44 12Q35 14 32 21" />
        <path d="M26 36Q8 42 1 23L10 25M26 36Q44 42 51 23L42 25M14 41Q26 37 38 41" />
        <path fill="currentColor" stroke="none" d="m26 16 2.6 7-2.6 8-2.6-8Z" />
      </svg>
      Make My Marriage
    </Link>
  );
}

export function Header() {
  return (
    <SessionProvider>
      <HomeNavigation />
    </SessionProvider>
  );
}

function HomeNavigation() {
  const { status } = useSession();
  const signedIn = status === "authenticated";
  const [open, setOpen] = useState(false);
  const [pastTop, setPastTop] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const update = () => setPastTop(window.scrollY > 48);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return (
    <header
      className={"masthead" + (open || pastTop ? " solid" : "")}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <div
        className="nav-wrap"
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a"))
            setOpen(false);
        }}
      >
        <Brand />
        <button
          type="button"
          className="menu"
          ref={toggle}
          aria-label={open ? "Close navigation" : "Open navigation"}
          aria-expanded={open}
          aria-controls="nav-links"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav
          aria-label="Primary"
          id="nav-links"
          className={open ? "expanded" : ""}
        >
          {links.map(([label, href]) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
          {status === "unauthenticated" && <Link href="/sign-in">Sign In</Link>}
        </nav>
        {status === "loading" ? (
          <span aria-hidden="true" className="nav-cta invisible">
            Dashboard
          </span>
        ) : (
          <Link
            className="nav-cta"
            href={signedIn ? "/dashboard" : "/register"}
          >
            {signedIn ? "Dashboard" : "Get Started"} <ArrowUpRight size={17} />
          </Link>
        )}
      </div>
    </header>
  );
}
