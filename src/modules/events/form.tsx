import { useState, type FormEvent } from "react";
import { eventInput, types, type EventInput } from "./schema";
import { instantAt, localParts, shiftDay } from "./time";

export function EventForm({
  date,
  initial,
  editing,
  save,
  busy,
}: {
  date: string;
  initial?: EventInput;
  editing: boolean;
  save: (input: EventInput) => void;
  busy: boolean;
}) {
  const [error, setError] = useState("");
  const [type, setType] = useState<keyof typeof types>(
    initial?.type ?? "WEDDING",
  );
  const [name, setName] = useState(initial?.name ?? types[type]);
  const start = initial ? localParts(initial.startAt) : null;
  const end = initial?.endAt ? localParts(initial.endAt) : null;
  const [day, setDay] = useState(start?.date ?? date);
  const [endDay, setEndDay] = useState(end?.date ?? day);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const value = (field: string) => String(form.get(field) ?? "").trim();
    const parsed = eventInput.safeParse({
      name,
      type,
      localDate: day,
      startAt: instantAt(day, value("start")),
      endAt: value("end") ? instantAt(endDay, value("end")) : null,
      venueName: value("venue"),
      address: value("address"),
      mapsUrl: value("map") || null,
      dressCode: value("dress") || null,
      description: value("notes") || null,
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.path[0] === "mapsUrl"
          ? "Enter a valid HTTPS map link."
          : "Check the date and times. The end must be after the start.",
      );
      return;
    }
    setError("");
    save(parsed.data);
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>
          Ceremony type
          <select
            value={type}
            onChange={(e) => {
              const next = e.target.value as keyof typeof types;
              if (!name || name === types[type])
                setName(next === "CUSTOM" ? "" : types[next]);
              setType(next);
            }}
          >
            {Object.entries(types).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Event name
          <input
            required
            maxLength={160}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Event date
          <input
            required
            type="date"
            value={day}
            onChange={(e) => {
              const next = e.target.value;
              if (next) {
                const offset = endDay
                  ? Math.round(
                      (Date.parse(endDay) - Date.parse(day)) / 86400000,
                    )
                  : 0;
                setEndDay(shiftDay(next, offset));
                setDay(next);
              }
            }}
          />
        </label>
        <label>
          Start time (IST)
          <input name="start" required type="time" defaultValue={start?.time} />
        </label>
        <label>
          End date
          <input
            type="date"
            min={day}
            value={endDay}
            onChange={(e) => setEndDay(e.target.value)}
          />
        </label>
        <label>
          End time (IST, optional)
          <input name="end" type="time" defaultValue={end?.time} />
        </label>
        <label>
          Venue name
          <input
            name="venue"
            required
            maxLength={160}
            defaultValue={initial?.venueName}
          />
        </label>
        <label>
          Dress code (optional)
          <input
            name="dress"
            maxLength={160}
            defaultValue={initial?.dressCode ?? ""}
          />
        </label>
        <label className="event-wide">
          Venue address
          <textarea
            name="address"
            required
            maxLength={500}
            defaultValue={initial?.address}
          />
        </label>
        <label className="event-wide">
          Map link (optional)
          <input
            name="map"
            type="url"
            maxLength={2048}
            placeholder="https://"
            defaultValue={initial?.mapsUrl ?? ""}
          />
        </label>
        <label className="event-wide">
          Notes (optional)
          <textarea
            name="notes"
            maxLength={2000}
            defaultValue={initial?.description ?? ""}
          />
        </label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <button className="event-primary" disabled={busy}>
        {busy ? "Saving…" : editing ? "Save changes" : "Create event"}
      </button>
    </form>
  );
}
