import { describe, expect, it } from "vitest";
import { importBatches, importByteLimit } from "@/modules/guests/batches";
import { importInput, type PreviewRow } from "@/modules/guests/schema";

function guests(count: number, notes: string): PreviewRow[] {
  return Array.from({ length: count }, (_, index) => ({
    rowIndex: index * 2,
    input: {
      name: "Guest " + index,
      kind: "INDIVIDUAL",
      side: "MUTUAL",
      invitedCount: 1,
      eventIds: ["a".repeat(24)],
      notes,
    },
    errors: [],
    duplicateCandidates: [],
  }));
}

describe("guest import batches", () => {
  it("splits UTF-8 payloads and keeps duplicate approvals tied to the right rows", () => {
    const rows = guests(50, "क".repeat(1800));
    const batches = [...importBatches(rows, [0, 98])];
    expect(batches.length).toBeGreaterThan(1);
    for (const batch of batches) {
      expect(Buffer.byteLength(JSON.stringify(batch))).toBeLessThanOrEqual(
        importByteLimit,
      );
      expect(importInput.safeParse(batch).success).toBe(true);
    }
    expect(batches.flatMap((batch) => batch.rows)).toEqual(
      rows.map((row) => row.input),
    );
    expect(
      batches.flatMap((batch) =>
        batch.acceptDuplicateRowIndexes.map((i) => batch.rows[i].name),
      ),
    ).toEqual(["Guest 0", "Guest 49"]);
  });
  it("still caps small batches at 50 rows", () => {
    const batches = [...importBatches(guests(51, "Hello"), [])];
    expect(batches.map((batch) => batch.rows.length)).toEqual([50, 1]);
  });
});
