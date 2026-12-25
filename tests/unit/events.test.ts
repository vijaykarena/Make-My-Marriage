import { describe, expect, it } from "vitest";
import { effectiveEnd, eventInput, eventStatus } from "@/modules/events/schema";

const input = {
  type: "CUSTOM",
  name: "Family dinner",
  localDate: "2027-03-04",
  startAt: "2027-03-04T00:30:00+05:30",
  venueName: "Terrace",
  address: "Pune",
};
describe("event timing", () => {
  it("uses the local date even when the UTC day differs", () => {
    const event = eventInput.parse(input);
    expect(effectiveEnd(event).toISOString()).toBe("2027-03-04T18:29:59.999Z");
    expect(
      eventInput.safeParse({ ...input, localDate: "2027-03-03" }).success,
    ).toBe(false);
  });
  it("rejects reversed times and unsafe map links", () => {
    expect(
      eventInput.safeParse({ ...input, endAt: input.startAt }).success,
    ).toBe(false);
    expect(
      eventInput.safeParse({ ...input, mapsUrl: "javascript:alert(1)" })
        .success,
    ).toBe(false);
    expect(
      eventInput.safeParse({
        ...input,
        mapsUrl: "https://user:pass@example.test",
      }).success,
    ).toBe(false);
  });
  it("switches status at the exact start and end, with cancellation taking precedence", () => {
    const event = {
      ...input,
      effectiveEndAt: effectiveEnd(eventInput.parse(input)),
    };
    const start = Date.parse(input.startAt);
    expect(eventStatus(event, start - 1)).toBe("UPCOMING");
    expect(eventStatus(event, start)).toBe("ONGOING");
    expect(eventStatus(event, event.effectiveEndAt.getTime())).toBe(
      "COMPLETED",
    );
    expect(eventStatus({ ...event, cancelledAt: new Date() }, start)).toBe(
      "CANCELLED",
    );
  });
});
