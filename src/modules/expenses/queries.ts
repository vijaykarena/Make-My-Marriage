import { createHmac } from "node:crypto";
import { z } from "zod";
import { Expense } from "@/models/expense";
import { WeddingEvent } from "@/models/event";
import { WeddingError } from "../wedding/service";
import { balance, categoryKey, categories, totals, type Option } from "./money";
import { filters } from "./schema";
import { expenseView, vendors } from "./service";

export function parseFilters(params: URLSearchParams, paged = true) {
  const parsed = filters.safeParse(Object.fromEntries(params));
  if (
    !parsed.success ||
    new Set(params.keys()).size !== params.size ||
    (!paged && ["limit", "cursor", "sort"].some((key) => params.has(key)))
  )
    throw new WeddingError(422, "INVALID_INPUT");
  const { from, to } = parsed.data;
  if (from && to && from > to) throw new WeddingError(422, "INVALID_INPUT");
  return parsed.data;
}
export type Filters = z.infer<typeof filters>;
function conditions(weddingId: string, filter: Filters) {
  const { q, category, eventId, vendorId, paymentStatus, from, to } = filter;
  const match: object[] = [{ weddingId }];
  if (category) match.push({ categoryNormalized: categoryKey(category) });
  if (eventId) match.push({ eventId });
  if (vendorId) match.push({ vendorId });
  if (from) match.push({ expenseDate: { $gte: from } });
  if (to) match.push({ expenseDate: { $lte: to } });
  if (q) {
    const pattern = {
      $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      $options: "i",
    };
    match.push({
      $or: [
        { title: pattern },
        { category: pattern },
        { "payments.payerName": pattern },
        { receiptReference: pattern },
      ],
    });
  }
  if (paymentStatus === "PAID")
    match.push({ $expr: { $eq: ["$paidPaise", "$amountPaise"] } });
  if (paymentStatus === "UNPAID")
    match.push({ paidPaise: 0, amountPaise: { $gt: 0 } });
  if (paymentStatus === "PARTIAL")
    match.push({
      paidPaise: { $gt: 0 },
      $expr: { $lt: ["$paidPaise", "$amountPaise"] },
    });
  return match;
}
export async function list(
  weddingId: string,
  filter: Filters,
  exporting = false,
) {
  const { cursor, limit, sort } = filter;
  const match = conditions(weddingId, filter);
  const field = sort === "dateDesc" ? "expenseDate" : "amountPaise";
  const scope = JSON.stringify([weddingId, { ...filter, cursor: undefined }]);
  function sign(value: string) {
    return (
      value +
      "." +
      createHmac("sha256", process.env.AUTH_SECRET!)
        .update(scope + ":" + value)
        .digest("base64url")
    );
  }
  if (cursor !== undefined) {
    const [value, id] = cursor.split(".");
    if (!id || sign(value + "." + id) !== cursor)
      throw new WeddingError(400, "INVALID_CURSOR");
    const last = field === "amountPaise" ? Number(value) : value;
    match.push({
      $or: [{ [field]: { $lt: last } }, { [field]: last, _id: { $lt: id } }],
    });
  }
  const rows = await Expense.find({ $and: match })
    .sort({ [field]: -1, _id: -1 })
    .limit(exporting ? 3001 : limit + 1)
    .lean();
  if (exporting && rows.length > 3000)
    throw new WeddingError(413, "EXPORT_TOO_LARGE");
  const hasMore = !exporting && rows.length > limit;
  const last = rows[limit - 1];
  return {
    data: (exporting ? rows : rows.slice(0, limit)).map(expenseView),
    page: {
      limit,
      hasMore,
      nextCursor: hasMore ? sign(last[field] + "." + last._id) : null,
    },
  };
}
export async function options(weddingId: string) {
  const [events, people, labels] = await Promise.all([
    WeddingEvent.find({ weddingId })
      .select("name localDate cancelledAt")
      .sort({ startAt: 1 })
      .lean(),
    vendors(weddingId),
    Expense.distinct("category", { weddingId }),
  ]);
  const names = new Map<string, string>();
  for (const label of [...categories, ...labels])
    if (!names.has(categoryKey(label))) names.set(categoryKey(label), label);
  return {
    events: events.map((e) => ({
      id: String(e._id),
      name: e.name + " · " + e.localDate,
      cancelled: !!e.cancelledAt,
    })),
    vendors: people,
    categories: [...names.values()].sort(),
  };
}
export async function summary(
  weddingId: string,
  filter: Filters,
  choices: Awaited<ReturnType<typeof options>>,
) {
  const rows = await Expense.find({ $and: conditions(weddingId, filter) })
    .select(
      "amountPaise paidPaise eventId vendorId category categoryNormalized",
    )
    .lean();
  function group(
    keyOf: (row: (typeof rows)[number]) => string | null,
    labels: Option[],
  ) {
    const groups = new Map<string | null, ReturnType<typeof balance>>();
    for (const row of rows) {
      const key = keyOf(row);
      const prior = groups.get(key) ?? balance(0, 0);
      groups.set(
        key,
        balance(
          prior.amountPaise + row.amountPaise,
          prior.paidPaise + row.paidPaise,
        ),
      );
    }
    return [...groups].map(([key, totals]) => ({
      key,
      label: labels.find((item) => item.id === key)?.name ?? "Unlinked",
      totals,
    }));
  }
  return {
    totals: totals(rows.map((row) => balance(row.amountPaise, row.paidPaise))),
    byCategory: group(
      (row) => row.categoryNormalized,
      choices.categories.map((name) => ({ id: categoryKey(name), name })),
    ),
    byEvent: group((row) => row.eventId?.toString() ?? null, choices.events),
    byVendor: group((row) => row.vendorId?.toString() ?? null, choices.vendors),
  };
}
export async function overview(weddingId: string) {
  const rows = await Expense.find({ weddingId })
    .select("amountPaise paidPaise")
    .lean();
  return totals(rows.map((row) => balance(row.amountPaise, row.paidPaise)));
}
export type Choices = Awaited<ReturnType<typeof options>>;
export type Summary = Awaited<ReturnType<typeof summary>>;
export async function expensePage(
  weddingId: string,
  query: Record<string, string | string[] | undefined>,
) {
  let params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string" && key in filters.shape && key !== "limit")
      params.set(key, value);
  }
  const parsed = filters.safeParse(Object.fromEntries(params));
  if (
    !parsed.success ||
    (parsed.data.from && parsed.data.to && parsed.data.from > parsed.data.to)
  )
    params = new URLSearchParams();
  const filter = parseFilters(params);
  const choices = await options(weddingId);
  const result = await list(weddingId, filter).catch((error) => {
    if (!(error instanceof WeddingError) || error.message !== "INVALID_CURSOR")
      throw error;
    params.delete("cursor");
    return list(weddingId, parseFilters(params));
  });
  const totals = await summary(weddingId, filter, choices);
  return {
    expenses: result.data,
    nextCursor: result.page.nextCursor,
    summary: totals,
    choices,
    query: params.toString(),
  };
}
