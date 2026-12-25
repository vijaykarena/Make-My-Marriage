import { useState, type FormEvent } from "react";
import { displayDate } from "../wedding/utils";
import { guestInput, sides, type GuestInput } from "./schema";
import type { GuestPage } from "./queries";
import type { GuestView } from "./service";

type Props = {
  guest?: GuestView;
  events: GuestPage["events"];
  categories: string[];
  busy: boolean;
  save: (input: GuestInput) => void;
  error: (message: string) => void;
};
export function GuestForm({
  guest,
  events,
  categories,
  busy,
  save,
  error,
}: Props) {
  const [family, setFamily] = useState(guest?.kind === "FAMILY");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const result = guestInput.safeParse({
      kind: family ? "FAMILY" : "INDIVIDUAL",
      name: value("name"),
      side: value("side"),
      invitedCount: family ? Number(value("count")) : 1,
      contactName: family ? value("contact") || null : null,
      email: value("email") || null,
      phone: value("phone") || null,
      category: value("category") || null,
      notes: value("notes") || null,
      eventIds: form.getAll("events"),
    });
    if (!result.success) {
      const field = result.error.issues[0].path[0];
      return error(
        field === "phone"
          ? "Enter a phone number with 7 to 15 digits."
          : field === "eventIds"
            ? "Select up to 20 ceremonies."
            : "Check the guest details and try again.",
      );
    }
    if (!result.data.eventIds.length && guest?.eventIds.length !== 0)
      return error("Select at least one ceremony.");
    save(result.data);
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>
          Guest type
          <select
            value={family ? "FAMILY" : "INDIVIDUAL"}
            onChange={(e) => setFamily(e.target.value === "FAMILY")}
          >
            <option value="INDIVIDUAL">Individual</option>
            <option value="FAMILY">Family</option>
          </select>
        </label>
        <label>
          Side
          <select name="side" defaultValue={guest?.side ?? "MUTUAL"}>
            {sides.map((side) => (
              <option key={side} value={side}>
                {side.toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <label className="guest-wide">
          {family ? "Family name" : "Guest name"}
          <input
            name="name"
            required
            maxLength={160}
            defaultValue={guest?.name}
          />
        </label>
        {family && (
          <>
            <label>
              People invited
              <input
                type="number"
                name="count"
                required
                min={1}
                max={100}
                defaultValue={guest?.invitedCount ?? 2}
              />
            </label>
            <label>
              Contact person (optional)
              <input
                name="contact"
                maxLength={120}
                defaultValue={guest?.contactName ?? ""}
              />
            </label>
          </>
        )}
        <label>
          Email (optional)
          <input
            name="email"
            type="email"
            maxLength={254}
            defaultValue={guest?.email ?? ""}
          />
        </label>
        <label>
          Phone (optional)
          <input
            name="phone"
            type="tel"
            maxLength={32}
            defaultValue={guest?.phone ?? ""}
          />
        </label>
        <label className="guest-wide">
          Category (optional)
          <input
            name="category"
            list="guest-categories"
            maxLength={80}
            defaultValue={guest?.category ?? ""}
            placeholder="Choose or type a category"
          />
        </label>
        <datalist id="guest-categories">
          {categories.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <div
          className="guest-wide guest-events"
          role="group"
          aria-label="Invited ceremonies"
        >
          <h3>Invited ceremonies</h3>
          {events.map((event) => (
            <label key={event.id}>
              <input
                type="checkbox"
                name="events"
                value={event.id}
                defaultChecked={
                  guest?.eventIds.includes(event.id) ?? events.length === 1
                }
              />
              {event.name} · {displayDate(event.localDate)}
            </label>
          ))}
          {!events.length && (
            <p>Add a ceremony in Events before adding guests.</p>
          )}
        </div>
        <label className="guest-wide">
          Notes (optional)
          <textarea
            name="notes"
            maxLength={2000}
            defaultValue={guest?.notes ?? ""}
          />
        </label>
      </fieldset>
      <button
        disabled={busy || (!events.length && !guest)}
        className="guest-primary"
      >
        {guest ? "Save changes" : "Create guest"}
      </button>
    </form>
  );
}
