import { z } from "zod";
import {
  checkId,
  readInput,
  weddingRequest,
  WeddingPage,
} from "../wedding/http";
import { requireMember, type Actor } from "../wedding/guards";
import { WeddingError } from "../wedding/service";
import { cell, csvResponse } from "../wedding/csv";
import { actions, newVendor, type Action } from "./schema";
import {
  changeExpense,
  getExpense,
  expenseView,
  saveVendor,
  type ExpenseView,
} from "./service";
import { parseFilters, list, options, summary } from "./queries";

type Context = {
  params: Promise<{
    weddingId: string;
    expenseId?: string;
    paymentId?: string;
  }>;
};
function write(action: Action["action"]) {
  return (req: Request, context: Context) =>
    weddingRequest(
      async (actor) => {
        const params = await context.params;
        const weddingId = checkId(params.weddingId);
        const id = action === "create" ? "" : checkId(params.expenseId);
        const paymentId =
          action === "editPayment" || action === "removePayment"
            ? checkId(params.paymentId)
            : "";
        if (req.headers.get("X-Expected-Account-Id") !== actor.id)
          throw new WeddingError(409, "ACCOUNT_CHANGED");
        const { body, key } = await readInput(
          req,
          action !== "edit",
          16 * 1024,
        );
        const parsed = actions[action].safeParse(body);
        if (!parsed.success) throw new WeddingError(422, "INVALID_INPUT");
        return changeExpense(
          actor,
          weddingId,
          id,
          { action, body: parsed.data } as Action,
          key || crypto.randomUUID(),
          paymentId,
        );
      },
      action === "create" || action === "addPayment"
        ? 201
        : action === "delete"
          ? 204
          : 200,
    );
}
export const createExpense = write("create");
export const editExpense = write("edit");
export const deleteExpense = write("delete");
export const addPayment = write("addPayment");
export const editPayment = write("editPayment");
export const removePayment = write("removePayment");
export function createVendor(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = checkId((await context.params).weddingId);
    if (req.headers.get("X-Expected-Account-Id") !== actor.id)
      throw new WeddingError(409, "ACCOUNT_CHANGED");
    const parsed = newVendor.safeParse((await readInput(req, false)).body);
    if (!parsed.success) throw new WeddingError(422, "INVALID_INPUT");
    return saveVendor(actor, weddingId, parsed.data.name, parsed.data.category);
  });
}
async function workspace(actor: Actor, context: Context) {
  const id = checkId((await context.params).weddingId);
  await requireMember(actor, id);
  return id;
}
export function expenseDetails(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    return expenseView(
      await getExpense(weddingId, checkId((await context.params).expenseId)),
    );
  });
}
export function listExpenses(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    const { data, page } = await list(
      weddingId,
      parseFilters(new URL(req.url).searchParams),
    );
    return new WeddingPage(data, page);
  });
}
export function expenseSummary(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    const filter = parseFilters(new URL(req.url).searchParams, false);
    return summary(weddingId, filter, await options(weddingId));
  });
}
export function expenseCategories(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    const params = new URL(req.url).searchParams;
    const parsed = z
      .strictObject({ q: z.string().trim().max(80).default("") })
      .safeParse(Object.fromEntries(params));
    if (!parsed.success || params.size > 1)
      throw new WeddingError(422, "INVALID_INPUT");
    const { categories } = await options(weddingId);
    return categories
      .filter((name) =>
        name.toLowerCase().includes(parsed.data.q.toLowerCase()),
      )
      .slice(0, 100);
  });
}
function* csvRows(expenses: ExpenseView[]) {
  yield "Expense ID,Title,Category,Expense date,Event ID,Vendor ID,Expense total (paise repeated),Paid (paise repeated),Outstanding (paise repeated),Status,Due (UTC),Notes,Receipt reference,Payment ID,Payment (paise),Payment date,Payer,Method,Kind,Payment notes";
  for (const expense of expenses) {
    const fields = [
      expense.id,
      expense.title,
      expense.category,
      expense.expenseDate,
      expense.eventId,
      expense.vendorId,
      expense.amountPaise,
      expense.paidPaise,
      expense.outstandingPaise,
      expense.paymentStatus,
      expense.dueAt,
      expense.notes,
      expense.receiptReference,
    ];
    for (const p of expense.payments.length ? expense.payments : [undefined]) {
      yield [
        ...fields,
        p?.id,
        p?.amountPaise,
        p?.paymentDate,
        p?.payerName,
        p?.method,
        p?.kind,
        p?.notes,
      ]
        .map((value) => cell(String(value ?? "")))
        .join(",");
    }
  }
}
export function exportExpenses(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = await workspace(actor, context);
    const params = new URL(req.url).searchParams;
    if (params.has("cursor") || params.has("limit"))
      throw new WeddingError(422, "INVALID_INPUT");
    const { data } = await list(weddingId, parseFilters(params), true);
    return csvResponse("expenses", csvRows(data));
  });
}
