import { LockKeyhole, MapPin, CalendarDays } from "lucide-react";
import type { Workspace } from "../service";
import { displayDate, daysUntil } from "../utils";
import { Countdown } from "./countdown";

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
}: {
  name: string;
  workspace: Workspace;
}) {
  const { wedding, role } = workspace;
  return (
    <div className="dashboard-cover">
      <div>
        <p className="ws-kicker">
          <LockKeyhole size={14} /> Private wedding
        </p>
        <h1>{wedding.title}</h1>
        <p className="dashboard-couple">
          {wedding.bride.name} &amp; {wedding.groom.name}
        </p>
        <p className="dashboard-details">
          <span>
            <CalendarDays size={16} />
            {displayDate(wedding.primaryDate)}
          </span>
          <span>
            <MapPin size={16} />
            {wedding.city}
          </span>
        </p>
        <p className="dashboard-user">
          {name} · {role === "ADMIN" ? "Administrator" : "Manager"}
        </p>
      </div>
      <Countdown
        date={wedding.primaryDate}
        initial={daysUntil(wedding.primaryDate)}
        expires={wedding.expiresAt.getTime()}
      />
    </div>
  );
}
