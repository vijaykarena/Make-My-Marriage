import { timezone } from "../wedding/utils";
import type { Ceremony } from "./schema";
const clock = new Intl.DateTimeFormat("en-IN", {
  timeZone: timezone,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
export function time(instant: string) {
  return clock.format(new Date(instant)).toUpperCase();
}
export function timing(event: Pick<Ceremony, "startAt" | "endAt">) {
  return (
    time(event.startAt) +
    (event.endAt ? " – " + time(event.endAt) : "") +
    " IST"
  );
}
export function localParts(instant: string) {
  const local = new Date(Date.parse(instant) + 330 * 60000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}
export function instantAt(date: string, time: string) {
  return date + "T" + time + ":00+05:30";
}
export function shiftDay(date: string, offset: number) {
  return new Date(Date.parse(date) + offset * 86400000)
    .toISOString()
    .slice(0, 10);
}
