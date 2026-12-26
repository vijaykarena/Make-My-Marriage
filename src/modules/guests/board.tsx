"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Upload } from "lucide-react";
import { displayDate } from "../wedding/utils";
import { sides, kinds } from "./schema";
import { GuestDialog, type Panel } from "./dialog";
import type { GuestPage } from "./queries";
import type { GuestView } from "./service";

type Props = GuestPage & { weddingId: string; accountId: string; add: boolean };
function Counts({ summary, events }: Pick<Props, "summary" | "events">) {
  return (
    <>
      <div className="guest-counts">
        <span>
          <strong>{summary.invitedMembers}</strong>People invited
        </span>
        <span>
          <strong>{summary.families}</strong>Families
        </span>
        <span>
          <strong>{summary.individuals}</strong>Individuals
        </span>
      </div>
      <details>
        <summary>Counts by side and ceremony</summary>
        <div className="guest-counts">
          {summary.bySide.map((group) => (
            <span key={group.side}>
              <strong>{group.invitedMembers}</strong>
              {group.side.toLowerCase()} side
            </span>
          ))}
        </div>
        {summary.perEvent.map((item) => {
          const event = events.find((event) => event.id === item.eventId)!;
          return (
            <div key={event.id} className="guest-row guest-count">
              <strong>
                {event.name} · {displayDate(event.localDate)}
              </strong>
              <span>
                {item.invitedUnits}{" "}
                {item.invitedUnits === 1 ? "entry" : "entries"} ·{" "}
                {item.invitedMembers} invited
                {item.attendingMembers > 0 &&
                  " · " + item.attendingMembers + " attending"}
              </span>
            </div>
          );
        })}
      </details>
    </>
  );
}
function Filters({
  query,
  events,
  categories,
  apply,
}: Pick<Props, "query" | "events" | "categories"> & {
  apply: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const params = new URLSearchParams(query);
  return (
    <form className="guest-filters" onSubmit={apply}>
      <input
        type="search"
        name="q"
        aria-label="Search guests"
        placeholder="Name, email or phone"
        maxLength={160}
        defaultValue={params.get("q") ?? ""}
      />
      <select
        name="kind"
        aria-label="Guest type filter"
        defaultValue={params.get("kind") ?? ""}
      >
        <option value="">All types</option>
        {kinds.map((kind) => (
          <option value={kind} key={kind}>
            {kind.toLowerCase()}
          </option>
        ))}
      </select>
      <select
        name="side"
        aria-label="Side filter"
        defaultValue={params.get("side") ?? ""}
      >
        <option value="">All sides</option>
        {sides.map((side) => (
          <option value={side} key={side}>
            {side.toLowerCase()}
          </option>
        ))}
      </select>
      <select
        name="category"
        aria-label="Category filter"
        defaultValue={params.get("category") ?? ""}
      >
        <option value="">All categories</option>
        {categories.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
      <select
        name="eventId"
        aria-label="Ceremony filter"
        defaultValue={params.get("eventId") ?? ""}
      >
        <option value="">All ceremonies</option>
        {events.map((event) => (
          <option value={event.id} key={event.id}>
            {event.name} · {displayDate(event.localDate)}
          </option>
        ))}
      </select>
      <select
        name="sort"
        aria-label="Sort guests"
        defaultValue={params.get("sort") ?? "nameAsc"}
      >
        <option value="nameAsc">Name A–Z</option>
        <option value="createdDesc">Newest first</option>
      </select>
      <div className="guest-actions">
        <button>Apply filters</button>
        <Link href="/dashboard?section=guests">Reset</Link>
      </div>
    </form>
  );
}
export function GuestBoard({
  guests,
  summary,
  events,
  categories,
  nextCursor,
  query,
  add,
  weddingId,
  accountId,
}: Props) {
  const router = useRouter();
  const [panel, setPanel] = useState<Panel | null>(add ? "create" : null);
  const [selected, setSelected] = useState<GuestView[]>([]);
  const [message, setMessage] = useState("");
  const page = new URLSearchParams(query);
  const paged = page.has("cursor");
  page.delete("cursor");
  const base = "/dashboard?section=guests";
  const filtered = page.size ? base + "&" + page : base;
  const checked = guests.filter((row) =>
    selected.some(
      (item) => item.id === row.id && item.revision === row.revision,
    ),
  );
  const openRows = Array.isArray(panel)
    ? panel
    : typeof panel === "object" && panel
      ? [panel]
      : [];
  const stale = openRows.some(
    (item) =>
      !guests.some(
        (row) => row.id === item.id && row.revision === item.revision,
      ),
  );
  function apply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(e.currentTarget))
      if (String(value).trim() && value !== "nameAsc")
        params.set(key, String(value).trim());
    setSelected([]);
    setMessage("");
    router.push(params.size ? base + "&" + params : base);
  }
  function close(notice?: string) {
    setPanel(null);
    if (notice) {
      setSelected([]);
      setMessage(notice);
    }
    if (add || notice)
      router.replace(
        notice && (panel === "create" || panel === "import") ? base : filtered,
        { scroll: false },
      );
    router.refresh();
  }
  return (
    <section className="dashboard-panel guest-board">
      <div className="guest-row">
        <h2>Guests</h2>
        <div className="guest-actions">
          <button onClick={() => setPanel("import")}>
            <Upload size={17} />
            Import CSV
          </button>
          <button className="guest-primary" onClick={() => setPanel("create")}>
            <Plus size={18} />
            Add guest
          </button>
        </div>
      </div>
      <Counts summary={summary} events={events} />
      <Filters
        key={query}
        query={query}
        events={events}
        categories={categories}
        apply={apply}
      />
      {message && <p role="status">{message}</p>}
      {guests.length > 0 && (
        <div className="guest-row">
          <label>
            <input
              type="checkbox"
              checked={checked.length === guests.length}
              onChange={(e) => setSelected(e.target.checked ? guests : [])}
            />
            Select all on this page
          </label>
          {checked.length > 0 && (
            <button onClick={() => setPanel(checked)}>
              Remove selected ({checked.length})
            </button>
          )}
        </div>
      )}
      {guests.length === 0 && (
        <p>
          {page.size
            ? "No guests match these filters."
            : events.length
              ? "Add an individual or family, or import a CSV."
              : "Add a ceremony in Events before adding guests."}
        </p>
      )}
      {guests.map((guest) => (
        <article className="guest-item" key={guest.id}>
          <input
            type="checkbox"
            aria-label={"Select " + guest.name}
            checked={checked.includes(guest)}
            onChange={(e) =>
              setSelected(
                e.target.checked
                  ? [...checked, guest]
                  : checked.filter((item) => item.id !== guest.id),
              )
            }
          />
          <button onClick={() => setPanel(guest)}>
            <span>
              <strong>{guest.name}</strong>
              <br />
              {guest.kind === "FAMILY" ? "Family" : "Individual"} ·{" "}
              {guest.invitedCount} invited · {guest.side.toLowerCase()}
              {guest.category && " · " + guest.category}
            </span>
            <span>
              {guest.eventIds.length
                ? events
                    .filter((item) => guest.eventIds.includes(item.id))
                    .map((item) => item.name)
                    .join(", ")
                : "Choose a ceremony"}
              <br />
              {guest.emailState === "NOT_SENT"
                ? "Not sent"
                : guest.emailState.toLowerCase()}{" "}
              · RSVP {guest.rsvpState.toLowerCase()}
            </span>
          </button>
        </article>
      ))}
      <div className="guest-row">
        {paged && (
          <Link href={filtered} onClick={() => setSelected([])}>
            First page
          </Link>
        )}
        {nextCursor && (
          <Link
            href={filtered + "&cursor=" + nextCursor}
            onClick={() => setSelected([])}
          >
            Next page
          </Link>
        )}
        <Link href="/dashboard?view=sample&section=guests">
          View sample guests
        </Link>
        {guests.length > 0 && (
          <a
            download
            href={"/api/v1/weddings/" + weddingId + "/exports/guests?" + page}
          >
            Export CSV
          </a>
        )}
      </div>
      {panel && (
        <GuestDialog
          panel={panel}
          events={events}
          categories={categories}
          accountId={accountId}
          weddingId={weddingId}
          close={close}
          stale={stale}
        />
      )}
    </section>
  );
}
