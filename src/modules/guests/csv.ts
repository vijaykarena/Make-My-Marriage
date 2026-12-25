import { parse } from "csv-parse/sync";
import { Guest } from "@/models/guest";
import { WeddingError } from "../wedding/service";
import { cell, csvResponse, restoreCell } from "../wedding/csv";
import {
  createInput,
  contactKeys,
  type PreviewRow,
  type GuestInput,
} from "./schema";
import { activeEvents, matchContact, type GuestView } from "./service";

const columns = [
  "kind",
  "name",
  "contactName",
  "email",
  "phone",
  "side",
  "category",
  "invitedCount",
  "eventIds",
  "notes",
];
export function template() {
  return csvResponse("guest-template", [columns.join(",")]);
}
export function exportGuests(guests: GuestView[]) {
  return csvResponse("guests", [
    columns.join(",") + ",emailState,rsvpState",
    ...guests.map((row) =>
      [
        row.kind,
        row.name,
        row.contactName,
        row.email,
        row.phone,
        row.side,
        row.category,
        row.invitedCount,
        row.eventIds.join(";"),
        row.notes,
        row.emailState,
        row.rsvpState,
      ]
        .map((value) => cell(String(value ?? "")))
        .join(","),
    ),
  ]);
}
function parseRows(file: Uint8Array) {
  let records: string[][];
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(file);
    records = parse(text, {
      bom: true,
      skip_empty_lines: true,
      relax_column_count: true,
      trim: true,
      to: 1002,
    });
  } catch {
    throw new WeddingError(422, "INVALID_CSV");
  }
  const header = records.shift();
  const exported =
    header?.slice(columns.length).join(",") === "emailState,rsvpState";
  if (
    !header ||
    (!exported && header.length !== columns.length) ||
    columns.some((name, index) => header[index] !== name) ||
    !records.length
  )
    throw new WeddingError(422, "INVALID_CSV");
  if (records.length > 1000) throw new WeddingError(413, "TOO_MANY_ROWS");
  return exported
    ? records.map((row) =>
        row.length === header.length
          ? row.slice(0, columns.length).map(restoreCell)
          : [],
      )
    : records;
}
function parseRow(
  values: string[],
  rowIndex: number,
  events: Set<string>,
): PreviewRow {
  const row: PreviewRow = { rowIndex, errors: [], duplicateCandidates: [] };
  if (values.length !== columns.length) {
    row.errors.push({
      path: "row",
      code: "COLUMNS",
      message: "Expected 10 columns.",
    });
    return row;
  }
  const [
    kind,
    name,
    contactName,
    email,
    phone,
    side,
    category,
    count,
    ids,
    notes,
  ] = values;
  const parsed = createInput.safeParse({
    kind: kind.toUpperCase(),
    name,
    contactName: contactName || undefined,
    email: email || undefined,
    phone: phone || undefined,
    side: side.toUpperCase() || undefined,
    category: category || undefined,
    invitedCount: /^\d+$/.test(count) ? Number(count) : 0,
    eventIds: ids ? ids.split(";").map((id) => id.trim()) : [],
    notes: notes || undefined,
  });
  if (!parsed.success) {
    row.errors = parsed.error.issues.map((issue) => ({
      path: issue.path.join("."),
      code: issue.code,
      message: issue.message,
    }));
    return row;
  }
  if (parsed.data.eventIds.some((id) => !events.has(id))) {
    row.errors.push({
      path: "eventIds",
      code: "INVALID_EVENT",
      message: "Use active ceremony IDs from this wedding.",
    });
    return row;
  }
  row.input = parsed.data;
  return row;
}
export async function preview(weddingId: string, file: Uint8Array) {
  const records = parseRows(file);
  const [events, existing] = await Promise.all([
    activeEvents(weddingId),
    Guest.find({ weddingId }).select("name email phone").lean(),
  ]);
  const ids = new Set(events.map((event) => event.id));
  const rows = records.map((values, index) => parseRow(values, index, ids));
  const seen = new Map<
    string,
    Map<string, Pick<GuestInput, "name" | "email" | "phone">>
  >();
  function index(
    id: string,
    contact: Pick<GuestInput, "name" | "email" | "phone">,
    row?: PreviewRow,
  ) {
    const keys = Object.entries(contactKeys(contact))
      .filter(([, value]) => value)
      .map(([key, value]) => key + ":" + value);
    const candidates = new Map<
      string,
      Pick<GuestInput, "name" | "email" | "phone">
    >();
    for (const key of keys) {
      const group = seen.get(key) ?? new Map();
      for (const [id, other] of group) candidates.set(id, other);
      if (group.size < 10) group.set(id, contact);
      seen.set(key, group);
    }
    if (row)
      row.duplicateCandidates = [...candidates]
        .slice(0, 10)
        .map(([guestId, other]) => ({
          guestId,
          name: other.name,
          matchedFields: matchContact(contact, other),
        }));
  }
  for (const guest of existing) index(String(guest._id), guest);
  for (const row of rows)
    if (row.input) index("row-" + (row.rowIndex + 2), row.input, row);
  const validCount = rows.filter((row) => row.input).length;
  return { rows, validCount, invalidCount: rows.length - validCount };
}
