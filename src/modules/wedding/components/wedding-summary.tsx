import { LockKeyhole, MapPin, CalendarDays, UserRound } from "lucide-react";
import type { Workspace } from "../service";
import { displayDate, daysUntil } from "../utils";
import { Countdown } from "./countdown";
import type { ReactNode } from "react";

export function Expired() {
  return (
    <main className="ws-welcome">
      <h1>This wedding is no longer available.</h1>
      <p>Your account is still active.</p>
    </main>
  );
}
export function WeddingSummary({
  name,
  workspace,
  children,
}: {
  name: string;
  workspace: Workspace;
  children?: ReactNode;
}) {
  const { wedding, role } = workspace;
  return (
    <main className="ws-dashboard">
      <div className="ws-cover">
        <p className="ws-kicker">
          <LockKeyhole size={14} /> Private wedding
        </p>
        <h1>{wedding.title}</h1>
        <p>
          {wedding.bride.name} <em>&amp;</em> {wedding.groom.name}
        </p>
        <Countdown
          date={wedding.primaryDate}
          initial={daysUntil(wedding.primaryDate)}
          expires={wedding.expiresAt.getTime()}
        />
      </div>
      <dl>
        {(
          [
            [CalendarDays, "Wedding date", displayDate(wedding.primaryDate)],
            [MapPin, "Location", wedding.city],
            [UserRound, role === "ADMIN" ? "Administrator" : "Manager", name],
          ] as const
        ).map(([Icon, label, value]) => (
          <div key={String(label)}>
            <dt>
              <Icon size={19} />
              {String(label)}
            </dt>
            <dd>{String(value)}</dd>
          </div>
        ))}
      </dl>
      {children}
    </main>
  );
}
