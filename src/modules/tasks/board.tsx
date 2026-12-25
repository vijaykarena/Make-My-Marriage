"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ListChecks, Plus, Columns3, List } from "lucide-react";
import { displayDate } from "../wedding/utils";
import { time } from "../events/time";
import { statuses, type TaskView } from "./schema";
import { TaskDialog, type Panel } from "./dialog";
import type { EventOption } from "./form";

const labels = {
  AVAILABLE: "Available",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  ALL: "All tasks",
  MINE: "My tasks",
  OVERDUE: "Overdue",
};
type Props = {
  tasks: TaskView[];
  events: EventOption[];
  weddingId: string;
  accountId: string;
  admin: boolean;
  add: boolean;
};
export function TaskBoard({
  tasks,
  events,
  weddingId,
  accountId,
  admin,
  add,
}: Props) {
  const router = useRouter();
  const [panel, setPanel] = useState<Panel | null>(add ? "create" : null);
  const [board, setBoard] = useState(false);
  const [filter, setFilter] = useState<keyof typeof labels>("ALL");
  const [selectedEvent, setEventId] = useState("");
  const eventId = events.some((event) => event.id === selectedEvent)
    ? selectedEvent
    : "";
  const [message, setMessage] = useState("");
  const visible = tasks.filter((task) => {
    if (eventId && task.eventId !== eventId) return false;
    if (filter === "MINE") return task.claimedBy === accountId;
    if (filter === "OVERDUE") return task.overdue;
    return filter === "ALL" || task.status === filter;
  });
  function open(next: Panel) {
    setMessage("");
    setPanel(next);
  }
  function close() {
    setPanel(null);
    if (add) router.replace("/dashboard?section=tasks", { scroll: false });
    router.refresh();
  }
  function card(task: TaskView) {
    const ceremony = events.find((event) => event.id === task.eventId);
    return (
      <button key={task.id} className="task-card" onClick={() => open(task)}>
        <strong>{task.title}</strong>
        <span>
          {labels[task.status]} · {task.priority.toLowerCase()} priority
        </span>
        <span>
          {task.ownerLabel ?? "Unclaimed"}
          {task.subtasks.length > 0 &&
            " · " +
              task.subtasks.filter((item) => item.done).length +
              " of " +
              task.subtasks.length +
              " subtasks"}
        </span>
        {ceremony && (
          <span>
            {ceremony.name} · {displayDate(ceremony.localDate)}
          </span>
        )}
        {task.dueAt && (
          <span className={task.overdue ? "task-late" : ""}>
            {task.overdue ? "Overdue" : "Due"} · {displayDate(task.dueAt)} ·{" "}
            {time(task.dueAt)} IST
          </span>
        )}
      </button>
    );
  }
  const selected =
    typeof panel === "object" && panel
      ? tasks.find((item) => item.id === panel.id)
      : undefined;
  return (
    <section className="dashboard-panel task-board">
      <div className="task-row">
        <h2>Tasks</h2>
        <div className="task-actions">
          <button onClick={() => open("checklist")}>
            <ListChecks size={17} />
            Wedding checklist
          </button>
          <button className="task-primary" onClick={() => open("create")}>
            <Plus size={17} />
            Add task
          </button>
        </div>
      </div>
      <div className="task-row">
        <div className="task-actions" role="group" aria-label="Task filters">
          {(["ALL", "MINE", ...statuses, "OVERDUE"] as const).map((key) => (
            <button
              key={key}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {labels[key]}
            </button>
          ))}
        </div>
        <div className="task-actions" role="group" aria-label="Task view">
          <button aria-pressed={!board} onClick={() => setBoard(false)}>
            <List size={17} />
            List
          </button>
          <button aria-pressed={board} onClick={() => setBoard(true)}>
            <Columns3 size={17} />
            Kanban
          </button>
        </div>
      </div>
      <div className="task-row">
        <select
          aria-label="Filter by ceremony"
          value={eventId}
          onChange={(e) => setEventId(e.target.value)}
        >
          <option value="">All ceremonies</option>
          {events.map((event) => (
            <option key={event.id} value={event.id}>
              {event.name} · {displayDate(event.localDate)}
            </option>
          ))}
        </select>
        <span>
          {visible.length} of {tasks.length} tasks
        </span>
      </div>
      {message && <p role="status">{message}</p>}
      {visible.length === 0 ? (
        <p className="task-empty">
          {tasks.length
            ? "No tasks match these filters."
            : "Add a task or choose items from the wedding checklist."}
        </p>
      ) : board ? (
        <div className="task-columns">
          {statuses.map((status) => {
            const column = visible.filter((task) => task.status === status);
            return (
              <section key={status}>
                <h3>
                  {labels[status]} · {column.length}
                </h3>
                {column.map(card)}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="task-list">{visible.map(card)}</div>
      )}
      <div className="task-row">
        <Link
          className="dashboard-example"
          href="/dashboard?view=sample&section=tasks"
        >
          View sample tasks
        </Link>
        {tasks.length > 0 && (
          <a download href={"/api/v1/weddings/" + weddingId + "/exports/tasks"}>
            Export tasks as CSV
          </a>
        )}
      </div>
      {panel && (
        <TaskDialog
          panel={panel}
          events={events}
          accountId={accountId}
          admin={admin}
          weddingId={weddingId}
          close={close}
          stale={
            typeof panel === "object" &&
            (!selected || selected.revision > panel.revision)
          }
          updated={(text, task) => {
            if (task) {
              setPanel(task);
              router.refresh();
              return;
            }
            setMessage(text);
            setFilter("ALL");
            setEventId("");
            close();
          }}
        />
      )}
    </section>
  );
}
