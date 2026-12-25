import type { GuestInput, PreviewRow } from "./schema";

export const importByteLimit = 256 * 1024;
export const importRowLimit = 50;

export function* importBatches(selected: PreviewRow[], accepted: number[]) {
  const encoder = new TextEncoder();
  let batch = {
    rows: [] as GuestInput[],
    acceptDuplicateRowIndexes: [] as number[],
  };
  for (const row of selected) {
    if (!row.input) continue;
    const includeDuplicate = accepted.includes(row.rowIndex);
    const next = {
      rows: [...batch.rows, row.input],
      acceptDuplicateRowIndexes: includeDuplicate
        ? [...batch.acceptDuplicateRowIndexes, batch.rows.length]
        : batch.acceptDuplicateRowIndexes,
    };
    if (
      next.rows.length > importRowLimit ||
      encoder.encode(JSON.stringify(next)).length > importByteLimit
    ) {
      yield batch;
      batch = {
        rows: [row.input],
        acceptDuplicateRowIndexes: includeDuplicate ? [0] : [],
      };
    } else {
      batch = next;
    }
  }
  if (batch.rows.length) yield batch;
}
