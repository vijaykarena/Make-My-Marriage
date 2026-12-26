"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { displayDate } from "../wedding/utils";
import type { GuestPage } from "../guests/queries";
import type { GuestView } from "../guests/service";
import { InvitationDialog } from "./dialog";

export function Invitations({
  guests,
  events,
  summary,
  accountId,
  weddingId,
  query,
  nextCursor,
  mail,
}: GuestPage & { accountId: string; weddingId: string; mail: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [panel, setPanel] = useState<GuestView[]>([]);
  const params = new URLSearchParams(query);
  const paged = params.has("cursor");
  params.delete("cursor");
  const base = "/dashboard?section=invitations";
  const filtered = params.size ? base + "&" + params : base;
  const checked = guests.filter((item) => selected.includes(item.id));
  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const filters = new URLSearchParams();
    for (const [name, value] of new FormData(e.currentTarget))
      if (String(value).trim()) filters.set(name, String(value).trim());
    setSelected([]);
    router.push(filters.size ? base + "&" + filters : base);
  }
  function close() {
    setPanel([]);
    setSelected([]);
    router.refresh();
  }
  return (
    <section className="dashboard-panel guest-board">
      <div className="guest-row">
        <h2>Invitations &amp; RSVP</h2>
        <Link href="/dashboard?section=guests">Manage guests</Link>
      </div>
      <div className="guest-counts">
        <span>
          <strong>{summary.invitationUnits}</strong>Invitation groups
        </span>
        <span>
          <strong>{summary.submittedUnits}</strong>Responded
        </span>
        <span>
          <strong>{summary.pendingUnits}</strong>Pending
        </span>
      </div>
      <details>
        <summary>Attendance by ceremony</summary>
        {summary.perEvent.map((row) => {
          const event = events.find((e) => e.id === row.eventId)!;
          return (
            <div className="guest-count guest-row" key={row.eventId}>
              <strong>
                {event.name} · {displayDate(event.localDate)}
              </strong>
              <span>
                {row.attendingMembers} attending · {row.invitedMembers} invited
                · {row.pendingUnits} pending groups
              </span>
            </div>
          );
        })}
      </details>
      <form key={query} onSubmit={search} className="guest-filters">
        <input
          type="search"
          name="q"
          aria-label="Search invitations"
          maxLength={160}
          placeholder="Name, email or phone"
          defaultValue={params.get("q") ?? ""}
        />
        <select
          name="rsvpState"
          aria-label="RSVP status"
          defaultValue={params.get("rsvpState") ?? ""}
        >
          <option value="">All responses</option>
          <option value="PENDING">Pending</option>
          <option value="SUBMITTED">Submitted</option>
        </select>
        <select
          name="eventId"
          aria-label="Ceremony"
          defaultValue={params.get("eventId") ?? ""}
        >
          <option value="">All ceremonies</option>
          {events.map((event) => (
            <option key={event.id} value={event.id}>
              {event.name} · {displayDate(event.localDate)}
            </option>
          ))}
        </select>
        <select
          name="revoked"
          aria-label="Link status"
          defaultValue={params.get("revoked") ?? ""}
        >
          <option value="">All links</option>
          <option value="false">Active</option>
          <option value="true">Revoked</option>
        </select>
        <select
          name="emailState"
          aria-label="Email status"
          defaultValue={params.get("emailState") ?? ""}
        >
          <option value="">All emails</option>
          <option value="NOT_SENT">Not sent</option>
          <option value="ACCEPTED">Accepted</option>
          <option value="FAILED">Failed</option>
          <option value="UNKNOWN">Unknown</option>
        </select>
        <div className="guest-actions">
          <button>Apply filters</button>
          <Link href={base}>Reset</Link>
        </div>
      </form>
      {mail && guests.length > 0 && (
        <div className="guest-row">
          <label>
            <input
              type="checkbox"
              checked={checked.length === guests.length}
              onChange={(e) =>
                setSelected(e.target.checked ? guests.map((row) => row.id) : [])
              }
            />
            Select this page
          </label>
          {checked.length > 0 && (
            <button onClick={() => setPanel(checked)}>
              Email selected ({checked.length})
            </button>
          )}
        </div>
      )}
      {!guests.length && (
        <p>
          {params.size
            ? "No matching invitations."
            : "Add guests to prepare their invitations."}
        </p>
      )}
      {guests.map((item) => (
        <article key={item.id} className="guest-item">
          {mail && (
            <input
              type="checkbox"
              aria-label={"Select " + item.name}
              checked={selected.includes(item.id)}
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? [...selected, item.id]
                    : selected.filter((id) => id !== item.id),
                )
              }
            />
          )}
          <button
            onClick={() => setPanel([item])}
            style={{ gridColumn: mail ? undefined : "1/-1" }}
          >
            <span>
              <strong>{item.name}</strong>
              <br />
              {item.invitedCount} invited · {item.eventIds.length} ceremonies
            </span>
            <span>
              RSVP {item.rsvpState.toLowerCase()}
              <br />
              {item.linkRevoked
                ? "Revoked"
                : item.emailState === "NOT_SENT"
                  ? item.tokenVersion
                    ? "Link ready"
                    : "Not shared"
                  : "Email " + item.emailState.toLowerCase()}
            </span>
          </button>
        </article>
      ))}
      <div className="guest-row">
        {paged && <Link href={filtered}>First page</Link>}
        {nextCursor && (
          <Link href={filtered + "&cursor=" + nextCursor}>Next page</Link>
        )}
        <Link href="/dashboard?view=sample&section=invitations">
          View sample invitations
        </Link>
      </div>
      {panel.length > 0 && (
        <InvitationDialog
          selected={panel}
          weddingId={weddingId}
          accountId={accountId}
          mail={mail}
          close={close}
        />
      )}
    </section>
  );
}
