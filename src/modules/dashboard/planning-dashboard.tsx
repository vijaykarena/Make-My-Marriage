import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowRight,
  CalendarDays,
  LayoutDashboard,
  ListChecks,
  Wallet,
  Users,
  MapPin,
  Menu,
} from "lucide-react";
import { features } from "./features";
import { money, type Totals } from "../expenses/money";
import type { Ceremony } from "../events/schema";
import { timing } from "../events/time";
import { displayDate } from "../wedding/utils";
import {
  PartnerSection,
  type PartnerAccess,
} from "../wedding/components/partner-section";

type Feature = (typeof features)[number];
type Props = {
  sample: boolean;
  section: string;
  summary: ReactNode;
  accountId: string;
  weddingId: string;
  partner: PartnerAccess | null;
  events: Ceremony[];
  taskCounts: { total: number; completed: number; overdue: number };
  expenseTotals: Totals;
  guestCounts: {
    invitationUnits: number;
    invitedMembers: number;
    submittedUnits: number;
  };
  liveSection: ReactNode;
  refresh: ReactNode;
};

function dashboardHref(sample: boolean, section?: string) {
  const query = new URLSearchParams();
  if (sample) query.set("view", "sample");
  if (section) query.set("section", section);
  return query.size ? "/dashboard?" + query : "/dashboard";
}

function Navigation({ sample, active }: { sample: boolean; active?: Feature }) {
  const links = (
    <nav aria-label="Wedding planning">
      <Link
        href={dashboardHref(sample)}
        aria-current={!active ? "page" : undefined}
      >
        <LayoutDashboard size={19} /> Dashboard
      </Link>
      {features.map(({ name, id, icon: Icon }) => (
        <Link
          key={id}
          href={dashboardHref(sample, id)}
          aria-current={id === active?.id ? "page" : undefined}
        >
          <Icon size={19} /> {name}
        </Link>
      ))}
    </nav>
  );
  return (
    <aside className="dashboard-nav">
      <div className="dashboard-nav-wide">{links}</div>
      <details key={active?.id} className="dashboard-nav-small">
        <summary>
          <Menu size={20} /> {active?.name ?? "Dashboard"}{" "}
          <span>All features</span>
        </summary>
        {links}
      </details>
    </aside>
  );
}

function SampleCover() {
  return (
    <div className="dashboard-cover">
      <div>
        <p className="ws-kicker">Sample wedding · 28 December 2026</p>
        <h1>Riya &amp; Aarav’s Wedding</h1>
        <p className="dashboard-details">
          <span>
            <CalendarDays size={16} />
            14 February 2027
          </span>
          <span>
            <MapPin size={16} />
            Ahmedabad, Gujarat
          </span>
        </p>
      </div>
      <strong>48 days to go</strong>
    </div>
  );
}

function FeatureCard({
  feature,
  sample,
}: {
  feature: Feature;
  sample: boolean;
}) {
  const { icon: Icon, name, id, total, detail, description } = feature;
  return (
    <Link className="dashboard-card" href={dashboardHref(sample, id)}>
      <span className="dashboard-card-title">
        <Icon size={20} /> {name} <ArrowRight size={16} />
      </span>
      {sample ? (
        <>
          <strong>{total}</strong>
          <span>{detail}</span>
        </>
      ) : (
        <>
          <span className="dashboard-coming">Coming soon</span>
          <span>{description}</span>
        </>
      )}
    </Link>
  );
}

function EventCard({ events }: { events: Ceremony[] }) {
  const count = events.filter((event) => !event.cancelledAt).length;
  const next = events.find((event) => event.status === "UPCOMING");
  const ongoing = events.find((event) => event.status === "ONGOING");
  return (
    <section className="dashboard-card event-card">
      <Link
        className="dashboard-card-title"
        href={dashboardHref(false, "events")}
      >
        <CalendarDays size={20} />
        Events
        <ArrowRight size={16} />
      </Link>
      <strong>
        {count} {count === 1 ? "event" : "events"}
      </strong>
      {next ? (
        <span>
          Next · {next.name}
          <br />
          {displayDate(next.localDate)}
          <br />
          {timing(next)}
        </span>
      ) : ongoing ? (
        <span>
          Ongoing · {ongoing.name}
          <br />
          {timing(ongoing)}
        </span>
      ) : (
        <span>{count ? "No upcoming events" : "Plan your first ceremony"}</span>
      )}
      <Link className="event-add" href="/dashboard?section=events&add=1">
        Add event
      </Link>
    </section>
  );
}
function TaskCard({ counts }: { counts: Props["taskCounts"] }) {
  const { total, completed, overdue } = counts;
  return (
    <section className="dashboard-card task-summary">
      <Link
        className="dashboard-card-title"
        href={dashboardHref(false, "tasks")}
      >
        <ListChecks size={20} />
        Tasks
        <ArrowRight size={16} />
      </Link>
      <strong>
        {completed} of {total}
      </strong>
      <span>Completed · {overdue} overdue</span>
      {total > 0 && (
        <progress aria-label="Tasks completed" value={completed} max={total} />
      )}
      <Link className="task-add" href="/dashboard?section=tasks&add=1">
        Add task
      </Link>
    </section>
  );
}
function GuestCard({ counts }: { counts: Props["guestCounts"] }) {
  return (
    <section className="dashboard-card">
      <Link
        className="dashboard-card-title"
        href={dashboardHref(false, "guests")}
      >
        <Users size={20} />
        Guests
        <ArrowRight size={16} />
      </Link>
      <strong>
        {counts.invitedMembers}{" "}
        {counts.invitedMembers === 1 ? "guest" : "guests"}
      </strong>
      <span>
        {counts.invitationUnits} invitation{" "}
        {counts.invitationUnits === 1 ? "group" : "groups"}
      </span>
      <Link className="guest-add" href="/dashboard?section=guests&add=1">
        Add guest
      </Link>
    </section>
  );
}
function ExpenseCard({ totals }: { totals: Totals }) {
  return (
    <section className="dashboard-card expense-summary">
      <Link
        className="dashboard-card-title"
        href={dashboardHref(false, "expenses")}
      >
        <Wallet size={20} />
        Expenses
        <ArrowRight size={16} />
      </Link>
      <strong>{money(totals.amountPaise)}</strong>
      <span>
        {money(totals.paidPaise)} paid
        <br />
        {money(totals.outstandingPaise)} outstanding
      </span>
      <Link className="expense-add" href="/dashboard?section=expenses&add=1">
        Add expense
      </Link>
    </section>
  );
}
function SampleRows({
  feature,
  overview = false,
}: {
  feature: Feature;
  overview?: boolean;
}) {
  const rows = overview
    ? feature.rows.filter(([name]) => name !== "Engagement").slice(0, 3)
    : feature.rows;
  return (
    <section className="dashboard-panel">
      <div className="dashboard-panel-heading">
        <h2>
          {overview && feature.id === "events"
            ? "Upcoming ceremonies"
            : feature.name}
        </h2>
        {overview && (
          <Link href={dashboardHref(true, feature.id)}>View all</Link>
        )}
      </div>
      {!overview && <p>{feature.description}</p>}
      {feature.id === "tasks" && (
        <progress aria-label="Tasks completed" value={28} max={40}>
          70%
        </progress>
      )}
      <ul>
        {rows.map(([name, detail]) => (
          <li key={name}>
            <strong>{name}</strong>
            <span>{detail}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PlanningDashboard({
  sample,
  section,
  summary,
  accountId,
  weddingId,
  partner,
  events,
  taskCounts,
  expenseTotals,
  guestCounts,
  liveSection,
  refresh,
}: Props) {
  const active = features.find((feature) => feature.id === section);
  const showPartner = !sample && (!active || active.id === "team");
  return (
    <main className="planning-dashboard">
      <Navigation sample={sample} active={active} />
      {refresh}
      <div className="dashboard-content">
        <div className="dashboard-toolbar">
          <h2>{sample ? "Sample dashboard" : "Your dashboard"}</h2>
          <Link
            href={dashboardHref(!sample, active?.id)}
            className="dashboard-switch"
          >
            {sample ? "Back to my wedding" : "View sample wedding"}
          </Link>
        </div>
        {sample ? <SampleCover /> : summary}
        {!active && (
          <div className="dashboard-stats">
            {features
              .slice(0, 4)
              .map((feature) =>
                !sample && feature.id === "events" ? (
                  <EventCard key={feature.id} events={events} />
                ) : !sample && feature.id === "tasks" ? (
                  <TaskCard key={feature.id} counts={taskCounts} />
                ) : !sample && feature.id === "guests" ? (
                  <GuestCard key={feature.id} counts={guestCounts} />
                ) : !sample && feature.id === "expenses" ? (
                  <ExpenseCard key={feature.id} totals={expenseTotals} />
                ) : (
                  <FeatureCard
                    key={feature.id}
                    feature={feature}
                    sample={sample}
                  />
                ),
              )}
          </div>
        )}
        <PartnerSection
          key={weddingId}
          accountId={accountId}
          weddingId={weddingId}
          access={showPartner ? partner : null}
        />
        {active ? (
          <>
            {sample ? (
              <>
                <div className="dashboard-sample-total">
                  <strong>{active.total}</strong> {active.detail}
                </div>
                <SampleRows feature={active} />
              </>
            ) : (
              (liveSection ?? (
                <section className="dashboard-panel">
                  <span className="dashboard-coming">Coming soon</span>
                  <h2>{active.name}</h2>
                  <p>{active.description}</p>
                  <Link
                    className="dashboard-example"
                    href={dashboardHref(true, active.id)}
                  >
                    View sample {active.name.toLowerCase()}{" "}
                    <ArrowRight size={16} />
                  </Link>
                </section>
              ))
            )}
            <Link className="dashboard-back" href={dashboardHref(sample)}>
              Back to overview
            </Link>
          </>
        ) : (
          <>
            {sample && (
              <div className="dashboard-schedule">
                <SampleRows feature={features[0]} overview />
                <SampleRows feature={features[1]} overview />
              </div>
            )}
            <h2 className="dashboard-heading">More planning tools</h2>
            <div className="dashboard-more">
              {features.slice(4).map((feature) =>
                !sample && feature.id === "invitations" ? (
                  <Link
                    key={feature.id}
                    className="dashboard-card"
                    href={dashboardHref(false, "invitations")}
                  >
                    <span className="dashboard-card-title">
                      <feature.icon size={20} />
                      {feature.name}
                      <ArrowRight size={16} />
                    </span>
                    <strong>
                      {guestCounts.submittedUnits} of{" "}
                      {guestCounts.invitationUnits}
                    </strong>
                    <span>
                      Groups responded ·{" "}
                      {guestCounts.invitationUnits - guestCounts.submittedUnits}{" "}
                      pending
                    </span>
                  </Link>
                ) : (
                  <FeatureCard
                    key={feature.id}
                    feature={feature}
                    sample={sample}
                  />
                ),
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
