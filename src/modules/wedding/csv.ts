import { WeddingError } from "./service";
const needsProtection = /^\s*[=+\-@]|^[\t\r\n]/;

export function restoreCell(value: string) {
  return value.startsWith("'") && needsProtection.test(value.slice(1))
    ? value.slice(1)
    : value;
}

export function cell(value: string) {
  const safe = needsProtection.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}
export function csvResponse(name: string, rows: Iterable<string>) {
  const lines = [];
  let size = 0;
  for (const row of rows) {
    size += Buffer.byteLength(row) + 2;
    if (size > 4_000_000) throw new WeddingError(413, "EXPORT_TOO_LARGE");
    lines.push(row);
  }
  return new Response(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="wedding-' + name + '.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
