import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { displayDate } from "../wedding/utils";
import { time } from "../events/time";
import { checklist } from "./checklist";
import { TaskForm, type EventOption } from "./form";
import type { TaskView } from "./schema";

export type Panel = "create" | "checklist" | TaskView;
type Props = {
  panel: Panel;
  events: EventOption[];
  accountId: string;
  admin: boolean;
  weddingId: string;
  close: () => void;
  updated: (message: string, task?: TaskView) => void;
  stale: boolean;
};
const errors: Record<string, string> = {
  TASK_ALREADY_CLAIMED:
    "Someone else claimed this task. Refresh to see who is handling it.",
  TASK_NOT_OWNER:
    "Only the person who claimed this task or an administrator can change its status.",
  STALE_REVISION: "This task changed. Refresh to see the latest version.",
  INVALID_TASK_STATE:
    "The task status changed. Refresh to see the latest version.",
  INVALID_EVENT:
    "This ceremony is no longer available. Choose a different ceremony.",
  SUBTASK_LIMIT: "A task can have up to 50 subtasks.",
  TOO_LARGE: "Shorten the description or subtask titles before saving.",
  INVALID_INPUT: "Check the task details and try again.",
  RATE_LIMITED: "Too many claims. Try again later.",
};
export function TaskDialog({
  panel,
  events,
  accountId,
  admin,
  weddingId,
  close,
  updated,
  stale,
}: Props) {
  const task = typeof panel === "string" ? undefined : panel;
  const [mode, setMode] = useState<"details" | "edit" | "delete" | "complete">(
    task ? "details" : "edit",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [keys, setKeys] = useState<string[]>(
    checklist.items.map((item) => item.key),
  );
  const modal = useRef<HTMLDialogElement>(null);
  const retry = useRef<{ request: string; key: string } | null>(null);
  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const path =
    "/api/v1/weddings/" + weddingId + "/tasks" + (task ? "/" + task.id : "");
  const owner = task?.claimedBy === accountId || admin;
  const ceremony = events.find((item) => item.id === task?.eventId);
  const rev = { expectedRevision: task?.revision };
  const title =
    panel === "checklist"
      ? checklist.title
      : mode === "edit"
        ? task
          ? "Edit task"
          : "Add task"
        : mode === "delete"
          ? "Delete task?"
          : mode === "complete"
            ? "Complete task?"
            : task?.title;
  async function send(
    suffix: string,
    method: string,
    body: object,
    keepOpen = false,
  ) {
    setError("");
    setBusy(true);
    try {
      const payload = JSON.stringify(body);
      const request = method + suffix + payload;
      if (retry.current?.request !== request)
        retry.current = { request, key: crypto.randomUUID() };
      const response = await fetch(path + suffix, {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-Expected-Account-Id": accountId,
          "Idempotency-Key": retry.current.key,
        },
        body: payload,
      });
      if (response.status === 204) {
        updated("Task deleted.");
        return;
      }
      const { data, error: failure } = await response.json();
      if (
        response.status === 401 ||
        response.status === 410 ||
        failure?.code === "ACCOUNT_CHANGED"
      ) {
        window.location.replace("/dashboard");
        return;
      }
      if (!response.ok) {
        setError(errors[failure.code] ?? "Couldn’t save this task. Try again.");
        return;
      }
      retry.current = null;
      if (panel === "checklist") {
        updated(
          data.createdCount +
            " added · " +
            data.skippedCount +
            " already on your checklist.",
        );
        return;
      }
      updated(
        task ? "Task updated." : "Task created.",
        keepOpen ? data : undefined,
      );
      return true;
    } catch {
      setError(
        "Couldn’t reach the server. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  function action(name: string) {
    void send("/" + name, "POST", name === "claim" ? {} : rev);
  }
  function subtask(id: string, method: string, body: object) {
    return send(
      "/subtasks" + (id ? "/" + id : ""),
      method,
      { ...rev, ...body },
      true,
    );
  }
  return (
    <dialog
      className="task-dialog"
      ref={modal}
      aria-labelledby="task-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="task-row">
        <h2 id="task-title">{title}</h2>
        <button aria-label="Close" disabled={busy} onClick={close}>
          <X size={20} />
        </button>
      </div>
      {stale ? (
        <p role="alert">
          This task changed. Close this window to review the latest version.
        </p>
      ) : panel === "checklist" ? (
        <>
          <p>
            Choose the tasks that fit your wedding. Existing checklist items are
            skipped.
          </p>
          <div className="task-checklist">
            {checklist.items.map((item) => (
              <label key={item.key}>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={keys.includes(item.key)}
                  onChange={(e) =>
                    setKeys(
                      e.target.checked
                        ? [...keys, item.key]
                        : keys.filter((key) => key !== item.key),
                    )
                  }
                />
                {item.title}
              </label>
            ))}
          </div>
          <button
            className="task-primary"
            disabled={busy || keys.length === 0}
            onClick={() =>
              send("/import-checklist", "POST", {
                templateId: checklist.templateId,
                version: checklist.version,
                itemKeys: keys,
              })
            }
          >
            Import checklist
          </button>
        </>
      ) : mode === "edit" ? (
        <TaskForm
          task={task}
          events={events}
          busy={busy}
          save={(body) => send("", task ? "PATCH" : "POST", body)}
        />
      ) : mode === "delete" || mode === "complete" ? (
        <>
          <p>
            {mode === "delete"
              ? "Permanently delete this task and its subtasks?"
              : "Some subtasks are still unchecked. Complete this task anyway?"}
          </p>
          <div className="task-actions">
            <button disabled={busy} onClick={() => setMode("details")}>
              Go back
            </button>
            <button
              className="task-primary"
              disabled={busy}
              onClick={() =>
                mode === "delete"
                  ? send("", "DELETE", { ...rev, confirm: true })
                  : action("complete")
              }
            >
              {mode === "delete" ? "Confirm deletion" : "Complete anyway"}
            </button>
          </div>
        </>
      ) : (
        task && (
          <>
            <p>
              {task.ownerLabel ?? "Available"} · {task.priority.toLowerCase()}{" "}
              priority
            </p>
            {task.dueAt && (
              <p>
                Due {displayDate(task.dueAt)} · {time(task.dueAt)} IST{" "}
                {task.overdue && "· Overdue"}
              </p>
            )}
            {ceremony && (
              <p>
                {ceremony.name} · {displayDate(ceremony.localDate)}
                {ceremony.cancelledAt && " · Cancelled"}
              </p>
            )}
            {task.description && <p>{task.description}</p>}
            <h3>Subtasks</h3>
            {task.subtasks.map((item) => (
              <form
                key={item.id}
                className="task-subtask"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const input = e.currentTarget.elements.namedItem(
                    "title",
                  ) as HTMLInputElement;
                  const title = input.value.trim();
                  if (await subtask(item.id, "PATCH", { title }))
                    input.value = title;
                }}
              >
                <input
                  type="checkbox"
                  aria-label={"Complete " + item.title}
                  disabled={busy}
                  checked={item.done}
                  onChange={(e) =>
                    subtask(item.id, "PATCH", { done: e.target.checked })
                  }
                />
                <input
                  aria-label="Subtask title"
                  name="title"
                  disabled={busy}
                  defaultValue={item.title}
                  maxLength={160}
                  required
                />
                <button disabled={busy}>Save</button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => subtask(item.id, "DELETE", {})}
                >
                  Remove
                </button>
              </form>
            ))}
            {task.subtasks.length < 50 && (
              <form
                className="task-row"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  if (
                    await subtask("", "POST", {
                      title: new FormData(form).get("title"),
                    })
                  )
                    form.reset();
                }}
              >
                <input
                  aria-label="New subtask"
                  name="title"
                  required
                  maxLength={160}
                  placeholder="New subtask"
                  disabled={busy}
                />
                <button disabled={busy}>Add subtask</button>
              </form>
            )}
            <div className="task-actions">
              {task.status === "AVAILABLE" && (
                <button
                  className="task-primary"
                  disabled={busy}
                  onClick={() => action("claim")}
                >
                  Claim task
                </button>
              )}
              {owner && task.status === "IN_PROGRESS" && (
                <>
                  <button
                    className="task-primary"
                    disabled={busy}
                    onClick={() =>
                      task.subtasks.some((item) => !item.done)
                        ? setMode("complete")
                        : action("complete")
                    }
                  >
                    Complete task
                  </button>
                  <button disabled={busy} onClick={() => action("release")}>
                    Release task
                  </button>
                </>
              )}
              {owner && task.status === "COMPLETED" && (
                <button disabled={busy} onClick={() => action("reopen")}>
                  Reopen task
                </button>
              )}
              <button disabled={busy} onClick={() => setMode("edit")}>
                Edit task
              </button>
              <button disabled={busy} onClick={() => setMode("delete")}>
                Delete task
              </button>
            </div>
          </>
        )
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
