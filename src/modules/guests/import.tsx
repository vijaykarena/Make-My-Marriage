import { useState } from "react";
import { importBatches } from "./batches";
import type { GuestPage } from "./queries";
import type { PreviewRow, BulkItem } from "./schema";

type Props = {
  events: GuestPage["events"];
  url: string;
  busy: boolean;
  send: (
    path: string,
    method: string,
    body: object,
    key?: string,
  ) => Promise<unknown>;
  close: (message: string) => void;
};
export function GuestImport({ events, url, busy, send, close }: Props) {
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [accepted, setAccepted] = useState<number[]>([]);
  const [key, setKey] = useState("");
  const [progress, setProgress] = useState("");
  const [results, setResults] = useState<BulkItem[]>([]);
  const selected = rows.filter(
    (row) =>
      row.input &&
      (!row.duplicateCandidates.length || accepted.includes(row.rowIndex)),
  );
  async function preview(file: File) {
    const form = new FormData();
    form.append("file", file);
    const result = (await send("/import/validate", "POST", form)) as
      { rows: PreviewRow[] } | undefined;
    if (result) {
      setRows(result.rows);
      setAccepted([]);
      setResults([]);
      setProgress("");
      setKey(crypto.randomUUID());
    }
  }
  async function submit() {
    const items: BulkItem[] = [];
    for (const batch of importBatches(selected, accepted)) {
      const offset = items.length;
      setProgress(
        "Saving " +
          (offset + 1) +
          "–" +
          (offset + batch.rows.length) +
          " of " +
          selected.length +
          "…",
      );
      const result = (await send(
        "/import",
        "POST",
        batch,
        key + ":" + offset,
      )) as { items: BulkItem[] } | undefined;
      if (!result) {
        setProgress("Retry this import to resume with the same rows.");
        return;
      }
      items.push(
        ...result.items.map((item) => ({
          ...item,
          index: selected[offset + item.index].rowIndex,
        })),
      );
    }
    const created = items.filter((item) => item.status === "SUCCEEDED").length;
    const message =
      created + " added · " + (rows.length - created) + " skipped or invalid.";
    if (created === selected.length) {
      close(message);
      return;
    }
    setResults(items);
    setProgress(message);
  }
  return (
    <>
      <p>
        Use the CSV template. Separate ceremony IDs with semicolons. Up to 1,000
        rows and 1 MB.
      </p>
      <a download href={url + "/import-template"}>
        Download CSV template
      </a>
      <details>
        <summary>Show ceremony IDs</summary>
        {events.map((event) => (
          <p key={event.id}>
            {event.name} · <code>{event.id}</code>
          </p>
        ))}
      </details>
      <label>
        Guest CSV
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              setRows([]);
              void preview(file);
            }
          }}
        />
      </label>
      {rows.length > 0 && (
        <>
          <p>
            {rows.filter((row) => row.input).length} valid ·{" "}
            {rows.filter((row) => !row.input).length} invalid
          </p>
          <div className="guest-preview">
            {rows.map((row) => (
              <div key={row.rowIndex}>
                <strong>
                  Row {row.rowIndex + 2} · {row.input?.name ?? "Invalid"}
                </strong>
                {row.errors.map((error, i) => (
                  <p key={i}>
                    {error.path} · {error.message}
                  </p>
                ))}
                {row.input && (
                  <p>
                    {row.input.invitedCount} invited ·{" "}
                    {row.input.side.toLowerCase()} ·{" "}
                    {row.input.eventIds
                      .map(
                        (id) => events.find((event) => event.id === id)?.name,
                      )
                      .join(", ")}
                  </p>
                )}
                {row.duplicateCandidates.length > 0 && (
                  <label>
                    <input
                      type="checkbox"
                      disabled={busy || !!progress}
                      checked={accepted.includes(row.rowIndex)}
                      onChange={(e) =>
                        setAccepted(
                          e.target.checked
                            ? [...accepted, row.rowIndex]
                            : accepted.filter(
                                (value) => value !== row.rowIndex,
                              ),
                        )
                      }
                    />
                    Import despite possible match with{" "}
                    {row.duplicateCandidates
                      .map((candidate) => candidate.name)
                      .join(", ")}
                  </label>
                )}
                {results
                  .filter(
                    (item) =>
                      item.index === row.rowIndex &&
                      item.status !== "SUCCEEDED",
                  )
                  .map((item) => (
                    <p key={item.index}>
                      Skipped ·{" "}
                      {item.code === "DUPLICATE_REVIEW"
                        ? "New duplicate found."
                        : "Check the guest details and ceremony selections."}
                    </p>
                  ))}
              </div>
            ))}
          </div>
          {progress && <p role="status">{progress}</p>}
          {results.length ? (
            <button onClick={() => close(progress)}>Done</button>
          ) : (
            <button
              className="guest-primary"
              disabled={busy || !selected.length}
              onClick={submit}
            >
              Import {selected.length}{" "}
              {selected.length === 1 ? "entry" : "entries"}
            </button>
          )}
        </>
      )}
    </>
  );
}
