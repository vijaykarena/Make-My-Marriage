"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
} from "lucide-react";
import { displayDate, today } from "../wedding/utils";
import { statuses, type Ceremony } from "./schema";
import { EventDialog, type Draft } from "./dialog";
import { shiftDay, timing } from "./time";

const labels = {
  ALL: "All events",
  UPCOMING: "Upcoming",
  ONGOING: "Ongoing",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
function Calendar({
  events,
  day,
  select,
}: {
  events: Ceremony[];
  day: string;
  select: (value: string) => void;
}) {
  const first = day.slice(0, 7) + "-01";
  const start = new Date(first);
  const offset = (start.getUTCDay() + 6) % 7;
  const days = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const month = start.toLocaleDateString("en-IN", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
  const items = Array.from(
    { length: Math.ceil((offset + days) / 7) * 7 },
    (_, i) => shiftDay(first, i - offset),
  );
  return (
    <div className="event-calendar">
      <div className="event-row">
        <button
          aria-label="Previous month"
          onClick={() => select(shiftDay(first, -1).slice(0, 7) + "-01")}
        >
          <ChevronLeft size={18} />
        </button>
        <h3>{month}</h3>
        <button
          aria-label="Next month"
          onClick={() => select(shiftDay(first, days))}
        >
          <ChevronRight size={18} />
        </button>
        <button onClick={() => select(today())}>Today</button>
      </div>
      <div className="event-grid">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => (
          <strong key={label}>{label}</strong>
        ))}
        {items.map((value) => {
          const matches = events.filter((item) => item.localDate === value);
          return (
            <button
              key={value}
              aria-label={
                displayDate(value) + ", " + matches.length + " events"
              }
              aria-pressed={day === value}
              className={
                value.slice(0, 7) === first.slice(0, 7) ? "" : "other-month"
              }
              onClick={() => select(value)}
            >
              {Number(value.slice(-2))}
              {matches.length > 0 && <span>{matches.length}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
export function EventRefresh() {
  const router = useRouter();
  useEffect(() => {
    function refresh() {
      if (document.visibilityState === "visible") router.refresh();
    }
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 30000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);
  return null;
}
export function EventSchedule({
  events,
  accountId,
  weddingId,
  version,
  primaryDate,
  add,
}: {
  events: Ceremony[];
  accountId: string;
  weddingId: string;
  version: number;
  primaryDate: string;
  add: boolean;
}) {
  const router = useRouter();
  const [calendar, setCalendar] = useState(false);
  const [day, select] = useState(
    events.find((e) => e.status === "UPCOMING" || e.status === "ONGOING")
      ?.localDate ?? primaryDate,
  );
  const [filter, setFilter] = useState<keyof typeof labels>("ALL");
  const [draft, setDraft] = useState<Draft | null>(
    add ? { date: primaryDate, version } : null,
  );
  const [message, setMessage] = useState("");
  const visible = events.filter((e) =>
    filter === "ALL" ? e.status !== "CANCELLED" : e.status === filter,
  );
  const rows = calendar ? visible.filter((e) => e.localDate === day) : visible;
  function open(event?: Ceremony) {
    setMessage("");
    setDraft({
      event,
      version,
      date: event?.localDate ?? (calendar ? day : primaryDate),
    });
  }
  function close() {
    setDraft(null);
    if (add) router.replace("/dashboard?section=events", { scroll: false });
  }
  return (
    <section className="dashboard-panel event-schedule">
      <div className="event-row">
        <h2>Events</h2>
        <button className="event-primary" onClick={() => open()}>
          <Plus size={18} /> Add event
        </button>
      </div>
      <div className="event-counts">
        {(["ALL", "UPCOMING", "ONGOING", "COMPLETED"] as const).map(
          (status) => (
            <div key={status}>
              <strong>
                {
                  events.filter((item) =>
                    status === "ALL"
                      ? item.status !== "CANCELLED"
                      : item.status === status,
                  ).length
                }
              </strong>{" "}
              {labels[status]}
            </div>
          ),
        )}
      </div>
      <div className="event-row">
        <div className="event-actions" role="group" aria-label="Event status">
          {(["ALL", ...statuses] as const).map((status) => (
            <button
              key={status}
              aria-pressed={filter === status}
              onClick={() => setFilter(status)}
            >
              {labels[status]}
            </button>
          ))}
        </div>
        <div className="event-actions" role="group" aria-label="Schedule view">
          <button aria-pressed={!calendar} onClick={() => setCalendar(false)}>
            Timeline
          </button>
          <button aria-pressed={calendar} onClick={() => setCalendar(true)}>
            <CalendarDays size={16} /> Calendar
          </button>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
      {calendar && (
        <>
          <Calendar events={visible} day={day} select={select} />
          <div className="event-row">
            <h3>{displayDate(day)}</h3>
            <button onClick={() => open()}>Add event for this date</button>
          </div>
        </>
      )}
      {rows.length === 0 && (
        <p className="event-empty">
          {calendar
            ? "No matching events on this date."
            : filter === "ALL"
              ? "Add your first ceremony to start planning."
              : "No events match this filter."}
        </p>
      )}
      {rows.map((event) => (
        <article key={event.id} className="event-item">
          <div className="event-date">{displayDate(event.localDate)}</div>
          <div>
            <h3>
              {event.name}{" "}
              <span className="event-status" data-status={event.status}>
                {labels[event.status]}
              </span>
            </h3>
            <p>
              <Clock size={15} />
              {timing(event)}
            </p>
            <p>
              <MapPin size={15} />
              {event.venueName}
            </p>
          </div>
          <button onClick={() => open(event)}>View details</button>
        </article>
      ))}
      <Link
        className="dashboard-example"
        href="/dashboard?view=sample&section=events"
      >
        View sample events
      </Link>
      {draft && (
        <EventDialog
          draft={draft}
          accountId={accountId}
          weddingId={weddingId}
          stale={draft.version !== version}
          close={() => {
            close();
            router.refresh();
          }}
          saved={(date) => {
            close();
            select(date);
            setFilter("ALL");
            setMessage(draft.event ? "Schedule updated." : "Event added.");
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
