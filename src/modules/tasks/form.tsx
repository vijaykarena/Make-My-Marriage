import { useState, type FormEvent } from "react";
import { localParts, instantAt } from "../events/time";
import { displayDate } from "../wedding/utils";
import { priorities, type TaskView } from "./schema";

export type EventOption = {
  id: string;
  name: string;
  localDate: string;
  cancelledAt: string | null;
};
export function TaskForm({
  task,
  events,
  busy,
  save,
}: {
  task?: TaskView;
  events: EventOption[];
  busy: boolean;
  save: (body: object) => void;
}) {
  const due = task?.dueAt ? localParts(task.dueAt) : null;
  const [subtasks, setSubtasks] = useState<string[]>([]);
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const date = value("date");
    const time = value("time");
    if (!date && time) {
      setError("Choose a due date for this time.");
      return;
    }
    const fields = {
      title: value("title"),
      description: value("description") || null,
      priority: value("priority"),
      eventId:
        value("eventId") === task?.eventId
          ? undefined
          : value("eventId") || null,
      dueAt: date ? instantAt(date, time || "23:59") : null,
    };
    if (!fields.title || subtasks.some((item) => !item.trim())) {
      setError("Enter a title for each task and subtask.");
      return;
    }
    setError("");
    save(
      task
        ? { ...fields, expectedRevision: task.revision }
        : { ...fields, subtasks: subtasks.map((title) => ({ title })) },
    );
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <label className="task-wide">
          Task title
          <input
            name="title"
            required
            maxLength={160}
            defaultValue={task?.title}
          />
        </label>
        <label className="task-wide">
          Description (optional)
          <textarea
            name="description"
            maxLength={2000}
            defaultValue={task?.description ?? ""}
          />
        </label>
        <label>
          Priority
          <select name="priority" defaultValue={task?.priority ?? "MEDIUM"}>
            {priorities.map((value) => (
              <option key={value} value={value}>
                {value.toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <label>
          Ceremony
          <select name="eventId" defaultValue={task?.eventId ?? ""}>
            <option value="">No ceremony</option>
            {events
              .filter(
                (event) => !event.cancelledAt || event.id === task?.eventId,
              )
              .map((event) => (
                <option value={event.id} key={event.id}>
                  {event.name} · {displayDate(event.localDate)}
                  {event.cancelledAt ? " (cancelled)" : ""}
                </option>
              ))}
          </select>
        </label>
        <label>
          Due date (optional)
          <input type="date" name="date" defaultValue={due?.date} />
        </label>
        <label>
          Due time (IST)
          <input type="time" name="time" defaultValue={due?.time} />
        </label>
        {!task && (
          <div className="task-wide">
            {subtasks.map((value, index) => (
              <div className="task-row" key={index}>
                <label>
                  Subtask {index + 1}
                  <input
                    required
                    maxLength={160}
                    value={value}
                    onChange={(e) =>
                      setSubtasks(
                        subtasks.map((item, i) =>
                          i === index ? e.target.value : item,
                        ),
                      )
                    }
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setSubtasks(subtasks.filter((_, i) => i !== index))
                  }
                >
                  Remove
                </button>
              </div>
            ))}
            {subtasks.length < 50 && (
              <button
                type="button"
                onClick={() => setSubtasks([...subtasks, ""])}
              >
                Add subtask
              </button>
            )}
          </div>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <button className="task-primary" disabled={busy}>
        {busy ? "Saving…" : task ? "Save changes" : "Create task"}
      </button>
    </form>
  );
}
