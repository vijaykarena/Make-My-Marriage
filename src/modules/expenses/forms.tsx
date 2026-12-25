import { useState, type FormEvent } from "react";
import { today, weddingDates } from "../wedding/utils";
import { localParts } from "../events/time";
import { kinds, methods, parseRupees, money } from "./money";
import type { Choices } from "./queries";
import type { ExpenseView, Payment } from "./service";

function amountInput(amount?: number) {
  return (
    <label>
      Amount (₹)
      <input
        name="amount"
        inputMode="decimal"
        required
        maxLength={12}
        defaultValue={amount === undefined ? "" : String(amount / 100)}
        placeholder="0.00"
      />
    </label>
  );
}
function values(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const value = (name: string) => String(form.get(name) ?? "").trim();
  return { value, amountPaise: parseRupees(value("amount")) };
}
type Props = {
  busy: boolean;
  save: (body: object) => void;
  error: (message: string) => void;
};
export function ExpenseForm({
  expense,
  choices,
  busy,
  save,
  error,
  addVendor,
}: {
  expense?: ExpenseView;
  choices: Choices;
  addVendor: (name: string, category: string) => Promise<string | undefined>;
} & Props) {
  const [vendorId, setVendorId] = useState(expense?.vendorId ?? "");
  const [newName, setNewName] = useState("");
  const [category, setCategory] = useState(expense?.category ?? "");
  const originalDueDate = expense?.dueAt ? localParts(expense.dueAt).date : "";
  function submit(event: FormEvent<HTMLFormElement>) {
    const { value, amountPaise } = values(event);
    if (amountPaise === null)
      return error("Enter an amount in rupees with up to two decimal places.");
    if (expense && amountPaise < expense.paidPaise)
      return error(
        "The total must cover " +
          money(expense.paidPaise) +
          " already paid. Correct the payments first.",
      );
    if (!category.trim() || !value("title"))
      return error("Enter a title and category.");
    if (newName.trim())
      return error(
        "Save the new vendor or clear its name before saving this expense.",
      );
    const day = value("due");
    save({
      title: value("title"),
      amountPaise,
      category,
      expenseDate: value("date"),
      ...(day !== originalDueDate && {
        dueAt: day ? weddingDates(day).finalEventEndAt.toISOString() : null,
      }),
      eventId: value("event") || null,
      vendorId: vendorId || null,
      notes: value("notes") || null,
      receiptReference: value("receipt") || null,
    });
  }
  async function createVendor() {
    if (!category.trim())
      return error("Choose a category before adding a vendor.");
    const id = await addVendor(newName.trim(), category.trim());
    if (id) {
      setVendorId(id);
      setNewName("");
    }
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <label className="expense-wide">
          Expense title
          <input
            name="title"
            required
            maxLength={160}
            defaultValue={expense?.title}
          />
        </label>
        {amountInput(expense?.amountPaise)}
        <label>
          Category
          <input
            required
            list="category-options"
            maxLength={80}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Choose or type a category"
          />
        </label>
        <datalist id="category-options">
          {choices.categories.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <label>
          Expense date
          <input
            type="date"
            name="date"
            required
            defaultValue={expense?.expenseDate ?? today()}
          />
        </label>
        <label>
          Due date (optional)
          <input type="date" name="due" defaultValue={originalDueDate} />
        </label>
        <label>
          Ceremony
          <select name="event" defaultValue={expense?.eventId ?? ""}>
            <option value="">No ceremony</option>
            {choices.events
              .filter((item) => !item.cancelled || item.id === expense?.eventId)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.cancelled ? " (cancelled)" : ""}
                </option>
              ))}
          </select>
        </label>
        <label>
          Vendor
          <select
            value={vendorId}
            onChange={(e) => setVendorId(e.target.value)}
          >
            <option value="">No vendor</option>
            {choices.vendors.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <div className="expense-row expense-wide">
          <input
            aria-label="New vendor name"
            placeholder="New vendor name"
            maxLength={160}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <button
            type="button"
            disabled={!newName.trim()}
            onClick={createVendor}
          >
            Add vendor
          </button>
        </div>
        <label className="expense-wide">
          Receipt reference (optional)
          <input
            name="receipt"
            maxLength={160}
            defaultValue={expense?.receiptReference ?? ""}
          />
        </label>
        <label className="expense-wide">
          Notes (optional)
          <textarea
            name="notes"
            maxLength={2000}
            defaultValue={expense?.notes ?? ""}
          />
        </label>
      </fieldset>
      <button className="expense-primary" disabled={busy}>
        {expense ? "Save changes" : "Create expense"}
      </button>
    </form>
  );
}
export function PaymentForm({
  expense,
  payment,
  payer,
  busy,
  save,
  error,
}: { expense: ExpenseView; payment?: Payment; payer: string } & Props) {
  const available = expense.outstandingPaise + (payment?.amountPaise ?? 0);
  function submit(event: FormEvent<HTMLFormElement>) {
    const { value, amountPaise } = values(event);
    if (!amountPaise)
      return error("Enter a positive amount with up to two decimal places.");
    if (amountPaise > available)
      return error("This payment can’t exceed " + money(available) + ".");
    save({
      amountPaise,
      paymentDate: value("date"),
      payerName: value("payer"),
      method: value("method"),
      kind: value("kind"),
      notes: value("notes") || null,
    });
  }
  return (
    <form onSubmit={submit}>
      <p>Available balance {money(available)}</p>
      <fieldset disabled={busy}>
        {amountInput(payment?.amountPaise)}
        <label>
          Payment date
          <input
            type="date"
            name="date"
            required
            defaultValue={payment?.paymentDate ?? today()}
          />
        </label>
        <label>
          Paid by
          <input
            name="payer"
            required
            maxLength={120}
            defaultValue={payment?.payerName ?? payer}
          />
        </label>
        <label>
          Method
          <select name="method" defaultValue={payment?.method ?? "UPI"}>
            {Object.entries(methods).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Payment type
          <select name="kind" defaultValue={payment?.kind ?? "INSTALLMENT"}>
            {Object.entries(kinds).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="expense-wide">
          Notes (optional)
          <textarea
            name="notes"
            maxLength={500}
            defaultValue={payment?.notes ?? ""}
          />
        </label>
      </fieldset>
      <button className="expense-primary" disabled={busy}>
        {payment ? "Save payment" : "Record payment"}
      </button>
    </form>
  );
}
