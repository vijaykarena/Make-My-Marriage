export const timezone = "Asia/Kolkata";
const dayMs = 86400000;
const localDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: timezone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function today(now = new Date()) {
  return localDay.format(now);
}
export function daysUntil(date: string, now = new Date()) {
  return (Date.parse(date) - Date.parse(today(now))) / dayMs;
}
export function displayDate(date: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "long",
    timeZone: timezone,
  }).format(new Date(date));
}
// India has no daylight saving transitions. Use the end of the local wedding day until events exist.
export function weddingDates(date: string) {
  const finalEventEndAt = new Date(date + "T23:59:59.999+05:30");
  return {
    finalEventEndAt,
    expiresAt: new Date(finalEventEndAt.getTime() + 7 * dayMs),
  };
}
export function firstName(name: string) {
  return name.trim().split(/\s+/)[0];
}
export function suggestedTitle(bride: string, groom: string) {
  const names = [firstName(bride), firstName(groom)].filter(Boolean);
  return names.length === 2 ? names.join(" & ") + "’s Wedding" : "";
}
export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0] ?? "")
    .join("")
    .toUpperCase();
}
