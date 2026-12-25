import { z } from "zod";
import { checklist } from "./checklist";
export const statuses = ["AVAILABLE", "IN_PROGRESS", "COMPLETED"] as const;
export const priorities = ["LOW", "MEDIUM", "HIGH"] as const;
export const taskId = z.string().regex(/^[a-f0-9]{24}$/);
const title = z.string().trim().min(1).max(160);
const fields = z.strictObject({
  title,
  description: z.string().trim().max(2000).nullish(),
  eventId: taskId.nullish(),
  priority: z.enum(priorities).optional(),
  dueAt: z.iso
    .datetime({ offset: true })
    .refine((value) => Number.isFinite(Date.parse(value)))
    .nullish(),
});
const revision = { expectedRevision: z.int().nonnegative() };
const transition = z.strictObject(revision);
export const actions = {
  create: fields.extend({
    subtasks: z
      .array(z.strictObject({ title, done: z.boolean().optional() }))
      .max(50)
      .optional(),
  }),
  edit: fields.partial().extend(revision),
  delete: z.strictObject({ ...revision, confirm: z.literal(true) }),
  claim: z.strictObject({}),
  release: transition,
  complete: transition,
  reopen: transition,
  addSubtask: z.strictObject({ ...revision, title }),
  editSubtask: z
    .strictObject({
      ...revision,
      title: title.optional(),
      done: z.boolean().optional(),
    })
    .refine((body) => body.title !== undefined || body.done !== undefined),
  removeSubtask: transition,
  import: z.strictObject({
    templateId: z.literal(checklist.templateId),
    version: z.literal(checklist.version),
    itemKeys: z
      .array(z.enum(checklist.items.map((item) => item.key)))
      .min(1)
      .max(checklist.items.length)
      .refine((keys) => new Set(keys).size === keys.length)
      .optional(),
  }),
};
export type TaskAction = {
  [K in keyof typeof actions]: {
    action: K;
    body: z.infer<(typeof actions)[K]>;
  };
}[keyof typeof actions];
export type TaskView = {
  id: string;
  title: string;
  description?: string | null;
  priority: (typeof priorities)[number];
  status: (typeof statuses)[number];
  dueAt?: string;
  overdue: boolean;
  eventId?: string;
  revision: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  claimedBy: string | null;
  claimedAt: string | null;
  ownerLabel?: string | null;
  completedAt: string | null;
  completedBy?: string;
  subtasks: {
    id: string;
    title: string;
    done: boolean;
    doneAt?: string;
    doneBy?: string;
  }[];
};
