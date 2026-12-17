import { test, expect } from "vitest";
import { weddingForm } from "@/modules/wedding/schema";
import {
  daysUntil,
  suggestedTitle,
  today,
  weddingDates,
} from "@/modules/wedding/utils";
test("India date boundaries and fallback expiry", () => {
  const instant = new Date("2027-02-13T18:30:00Z");
  expect(today(instant)).toBe("2027-02-14");
  expect(daysUntil("2027-02-14", instant)).toBe(0);
  expect(daysUntil("2027-02-14", new Date(+instant - 1))).toBe(1);
  expect(weddingDates("2027-02-14").expiresAt.toISOString()).toBe(
    "2027-02-21T18:29:59.999Z",
  );
});
test("details require a couple declaration and a real nonpast date", () => {
  const details = {
    partner: "groom",
    bride: { name: " Riya Patel " },
    groom: { name: "Aarav" },
    title: "Wedding",
    city: "Delhi",
    primaryDate: today(),
  };
  expect(weddingForm.parse(details).bride.name).toBe("Riya Patel");
  for (const change of [
    { partner: "manager" },
    { primaryDate: "2031-02-29" },
    { primaryDate: "2000-01-01" },
    { role: "ADMIN" },
    { bride: { name: " " } },
    { city: " " },
  ])
    expect(weddingForm.safeParse({ ...details, ...change }).success).toBe(
      false,
    );
  expect(suggestedTitle(details.bride.name, details.groom.name)).toBe(
    "Riya & Aarav’s Wedding",
  );
});
