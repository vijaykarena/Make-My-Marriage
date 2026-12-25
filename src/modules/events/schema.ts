import { z } from "zod";
import { timezone, today, weddingDates } from "../wedding/utils";

export const types = {
  ENGAGEMENT: "Engagement",
  MEHENDI: "Mehendi",
  HALDI: "Haldi",
  SANGEET: "Sangeet",
  GARBA: "Garba",
  WEDDING: "Wedding",
  RECEPTION: "Reception",
  RITUAL: "Pooja / Ritual",
  CUSTOM: "Custom",
} as const;
export const statuses = [
  "UPCOMING",
  "ONGOING",
  "COMPLETED",
  "CANCELLED",
] as const;
const required = (max: number) => z.string().trim().min(1).max(max);
const optional = (max: number) => required(max).nullish();
export const instant = z.iso
  .datetime({ offset: true })
  .refine((value) => Number.isFinite(Date.parse(value)));
const fields = z.strictObject({
  type: z.enum(Object.keys(types) as (keyof typeof types)[]),
  name: required(160),
  localDate: z.iso.date(),
  timezone: z.literal(timezone).optional(),
  startAt: instant,
  endAt: instant.nullish(),
  venueName: required(160),
  address: required(500),
  mapsUrl: optional(2048).refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        value.startsWith("https://")
      );
    } catch {
      return false;
    }
  }),
  dressCode: optional(160),
  description: optional(2000),
});
export const eventInput = fields
  .strip()
  .refine(
    (value) =>
      today(new Date(value.startAt)) === value.localDate &&
      (!value.endAt || Date.parse(value.endAt) > Date.parse(value.startAt)),
  );
export type EventInput = z.infer<typeof eventInput>;
const lifecycle = {
  expectedLifecycleVersion: z.int().nonnegative(),
  confirmImmediateExpiry: z.boolean().optional(),
};
const versions = { ...lifecycle, expectedRevision: z.int().nonnegative() };
const confirm = { ...versions, confirm: z.literal(true) };
export const mutations = {
  create: fields.extend(lifecycle),
  edit: fields.partial().extend(versions),
  cancel: z.strictObject(confirm),
  delete: z.strictObject({
    ...confirm,
    albumAction: z.enum(["KEEP_AS_CUSTOM", "DELETE"]),
  }),
};
export type Mutation = {
  [K in keyof typeof mutations]: {
    action: K;
    body: z.infer<(typeof mutations)[K]>;
  };
}[keyof typeof mutations];
export function effectiveEnd(input: EventInput) {
  return input.endAt
    ? new Date(input.endAt)
    : weddingDates(input.localDate).finalEventEndAt;
}
export function eventStatus(
  event: {
    cancelledAt?: unknown;
    startAt: string | Date;
    effectiveEndAt: string | Date;
  },
  now: number,
) {
  if (event.cancelledAt) return "CANCELLED";
  if (new Date(event.startAt).getTime() > now) return "UPCOMING";
  return new Date(event.effectiveEndAt).getTime() > now
    ? "ONGOING"
    : "COMPLETED";
}
export type Ceremony = EventInput & {
  id: string;
  revision: number;
  status: ReturnType<typeof eventStatus>;
  effectiveEndAt: string;
  cancelledAt: string | null;
  albumId: string;
  createdAt: string;
  updatedAt: string;
};
export type Preview = {
  affectedCounts: { tasks: number; expenses: number; guestUnits: number };
  revision: number;
  lifecycleVersion: number;
  newExpiresAt: string;
  wouldExpireNow: boolean;
};
