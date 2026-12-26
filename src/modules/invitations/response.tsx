import { useState, type FormEvent } from "react";
import { displayDate } from "../wedding/utils";
import { timing } from "../events/time";
import type { GuestView, InvitationView } from "./service";
import type { Answer } from "./schema";

type Props = {
  events: GuestView["events"];
  limit: number;
  responses: GuestView["answers"];
  member?: InvitationView;
  busy: boolean;
  save: (answers: Answer[], reason: string) => void;
};
export function ResponseForm({
  events,
  limit,
  responses,
  member,
  busy,
  save,
}: Props) {
  const [review, setReview] = useState<Answer[]>();
  const [reason, setReason] = useState("");
  const [answers, setAnswers] = useState<Record<string, Answer>>(() =>
    Object.fromEntries(responses.map((item) => [item.eventId, item])),
  );
  const [error, setError] = useState("");
  function update(
    eventId: string,
    decision: Answer["decision"],
    attendeeCount: number,
  ) {
    setAnswers({ ...answers, [eventId]: { eventId, decision, attendeeCount } });
  }
  function reviewAnswers(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const items = events.map((event) => answers[event.id]).filter(Boolean);
    if (
      items.length !== events.length ||
      items.some(
        (answer) =>
          answer.decision === "ATTENDING" &&
          (answer.attendeeCount < 1 || answer.attendeeCount > limit),
      )
    )
      return setError(
        "Choose attendance and a valid headcount for each ceremony.",
      );
    if (member && !reason.trim())
      return setError("Enter a reason for recording this response.");
    setError("");
    setReview(items);
  }
  if (review)
    return (
      <section className="rsvp-review">
        <h3>Review RSVP</h3>
        {events.map((event, index) => (
          <p key={event.id}>
            {event.name} ·{" "}
            {review[index].decision === "DECLINED"
              ? "Declined"
              : review[index].attendeeCount + " attending"}
          </p>
        ))}
        <p>
          {member?.rsvpState === "SUBMITTED"
            ? "This will update the recorded response."
            : "Guests can submit their RSVP only once. Contact the hosts for changes."}
        </p>
        <div className="rsvp-actions">
          <button disabled={busy} onClick={() => setReview(undefined)}>
            Go back
          </button>
          <button
            disabled={busy}
            className="rsvp-primary"
            onClick={() => save(review, reason.trim())}
          >
            {member ? "Confirm response" : "Confirm RSVP"}
          </button>
        </div>
      </section>
    );
  return (
    <form className="rsvp-form" onSubmit={reviewAnswers}>
      {events.map((event) => {
        const answer = answers[event.id];
        return (
          <fieldset key={event.id} disabled={busy}>
            <legend>{event.name}</legend>
            <p>
              {displayDate(event.localDate)} · {timing(event)}
            </p>
            <label>
              <input
                type="radio"
                name={event.id}
                checked={answer?.decision === "ATTENDING"}
                onChange={() => update(event.id, "ATTENDING", limit)}
              />
              Attending
            </label>
            <label>
              <input
                type="radio"
                name={event.id}
                checked={answer?.decision === "DECLINED"}
                onChange={() => update(event.id, "DECLINED", 0)}
              />
              Decline
            </label>
            {answer?.decision === "ATTENDING" && (
              <label>
                People attending
                <input
                  type="number"
                  min={1}
                  max={limit}
                  required
                  value={answer.attendeeCount || ""}
                  onChange={(e) =>
                    update(event.id, "ATTENDING", Number(e.target.value))
                  }
                />
              </label>
            )}
          </fieldset>
        );
      })}
      {member && (
        <label>
          Reason
          <textarea
            required
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="rsvp-primary" disabled={busy}>
        Review RSVP
      </button>
    </form>
  );
}
export function InvitationDetails({ data }: { data: GuestView }) {
  return (
    <>
      <h2>
        {data.brideName} &amp; {data.groomName}
      </h2>
      <p>
        {data.guestName} · {data.invitedCount}{" "}
        {data.invitedCount === 1 ? "person" : "people"} invited
      </p>
      {data.rsvpDeadlineAt && (
        <p>
          RSVP by {displayDate(data.rsvpDeadlineAt)} ·{" "}
          {timing({ startAt: data.rsvpDeadlineAt })}
        </p>
      )}
      {data.events.map((event) => {
        const answer = data.answers.find((item) => item.eventId === event.id);
        return (
          <article key={event.id} className="rsvp-event">
            <h3>{event.name}</h3>
            <p>
              {displayDate(event.localDate)} · {timing(event)}
            </p>
            <p>
              {event.venueName} · {event.address}
            </p>
            {event.mapsUrl && (
              <a href={event.mapsUrl} target="_blank" rel="noopener noreferrer">
                View map
              </a>
            )}
            {event.dressCode && <p>Dress code · {event.dressCode}</p>}
            {event.description && <p>{event.description}</p>}
            {answer && (
              <strong>
                {answer.decision === "DECLINED"
                  ? "Declined"
                  : answer.attendeeCount + " attending"}
              </strong>
            )}
            {data.rsvpState === "SUBMITTED" && !answer && (
              <p>Contact the hosts to confirm this ceremony.</p>
            )}
          </article>
        );
      })}
      {!data.events.length && (
        <p>No active ceremonies. Contact the hosts for updates.</p>
      )}
    </>
  );
}
