"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus } from "lucide-react";
import { displayDate } from "../wedding/utils";
import { money, statuses, type Totals } from "./money";
import { ExpenseDialog } from "./dialog";
import type { Choices, Summary } from "./queries";
import type { ExpenseView } from "./service";

type Props = {
  weddingId: string;
  accountId: string;
  payer: string;
  choices: Choices;
  expenses: ExpenseView[];
  summary: Summary;
  query: string;
  nextCursor: string | null;
  add: boolean;
};
function Amounts({ value }: { value: Totals }) {
  return (
    <div className="expense-amounts">
      <span>
        Total <strong>{money(value.amountPaise)}</strong>
      </span>
      <span>
        Paid <strong>{money(value.paidPaise)}</strong>
      </span>
      <span>
        Outstanding <strong>{money(value.outstandingPaise)}</strong>
      </span>
    </div>
  );
}
function Breakdown({ summary }: { summary: Summary }) {
  const [group, setGroup] = useState<"byCategory" | "byEvent" | "byVendor">(
    "byCategory",
  );
  return (
    <details className="expense-groups">
      <summary>Breakdown by category, ceremony or vendor</summary>
      <select
        aria-label="Breakdown"
        value={group}
        onChange={(e) => setGroup(e.target.value as typeof group)}
      >
        <option value="byCategory">By category</option>
        <option value="byEvent">By ceremony</option>
        <option value="byVendor">By vendor</option>
      </select>
      {summary[group].map((item) => (
        <div className="expense-group" key={item.key ?? "none"}>
          <strong>{item.label}</strong>
          <Amounts value={item.totals} />
        </div>
      ))}
    </details>
  );
}
export function ExpenseBoard({
  weddingId,
  accountId,
  payer,
  choices,
  expenses,
  summary,
  query,
  nextCursor,
  add,
}: Props) {
  const router = useRouter();
  const [panel, setPanel] = useState<ExpenseView | "create" | null>(
    add ? "create" : null,
  );
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const params = new URLSearchParams(query);
  const base = "/dashboard?section=expenses";
  const expense = panel === "create" ? undefined : (panel ?? undefined);
  const current = expenses.find((item) => item.id === expense?.id);
  const page = new URLSearchParams(params);
  page.delete("cursor");
  const filtered = page.size ? base + "&" + page : base;
  function apply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const search = new URLSearchParams();
    for (const [name, value] of data)
      if (String(value).trim()) search.set(name, String(value).trim());
    const from = search.get("from");
    const to = search.get("to");
    if (from && to && from > to) {
      setError("Choose an end date on or after the start date.");
      return;
    }
    setError("");
    setMessage("");
    router.push(base + "&" + search);
  }
  function close(notice?: string) {
    setPanel(null);
    if (notice) setMessage(notice);
    if (add || notice)
      router.replace(notice && panel === "create" ? base : filtered, {
        scroll: false,
      });
    router.refresh();
  }
  return (
    <section className="dashboard-panel expense-board">
      <div className="expense-row">
        <h2>Expenses</h2>
        <button className="expense-primary" onClick={() => setPanel("create")}>
          <Plus size={18} />
          Add expense
        </button>
      </div>
      <Amounts value={summary.totals} />
      <Breakdown summary={summary} />
      <form key={query} className="expense-filters" onSubmit={apply}>
        <input
          type="search"
          name="q"
          aria-label="Search expenses"
          placeholder="Search expenses"
          maxLength={160}
          defaultValue={params.get("q") ?? ""}
        />
        <select
          name="category"
          aria-label="Category filter"
          defaultValue={params.get("category") ?? ""}
        >
          <option value="">All categories</option>
          {choices.categories.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <select
          name="paymentStatus"
          aria-label="Payment status"
          defaultValue={params.get("paymentStatus") ?? ""}
        >
          <option value="">All statuses</option>
          {statuses.map((status) => (
            <option key={status} value={status}>
              {status.toLowerCase()}
            </option>
          ))}
        </select>
        <select
          name="eventId"
          aria-label="Ceremony filter"
          defaultValue={params.get("eventId") ?? ""}
        >
          <option value="">All ceremonies</option>
          {choices.events.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          name="vendorId"
          aria-label="Vendor filter"
          defaultValue={params.get("vendorId") ?? ""}
        >
          <option value="">All vendors</option>
          {choices.vendors.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          name="sort"
          aria-label="Sort expenses"
          defaultValue={params.get("sort") ?? "dateDesc"}
        >
          <option value="dateDesc">Newest first</option>
          <option value="amountDesc">Highest amount first</option>
        </select>
        <label>
          From
          <input
            type="date"
            name="from"
            defaultValue={params.get("from") ?? ""}
          />
        </label>
        <label>
          To
          <input type="date" name="to" defaultValue={params.get("to") ?? ""} />
        </label>
        <div className="expense-actions">
          <button>Apply filters</button>
          <Link
            href={base}
            onClick={() => {
              setError("");
              setMessage("");
            }}
          >
            Reset
          </Link>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {expenses.length === 0 && (
        <p>
          {page.size
            ? "No expenses match these filters."
            : "Add an expense to start tracking payments."}
        </p>
      )}
      {expenses.map((item) => (
        <button
          key={item.id}
          className="expense-item"
          onClick={() => setPanel(item)}
        >
          <span>
            <strong>{item.title}</strong>
            <br />
            {item.category} · {displayDate(item.expenseDate)} ·{" "}
            {item.paymentStatus.toLowerCase()}
          </span>
          <Amounts value={item} />
        </button>
      ))}
      <div className="expense-row">
        {params.has("cursor") && <Link href={filtered}>First page</Link>}
        {nextCursor && (
          <Link href={filtered + "&cursor=" + nextCursor}>Next page</Link>
        )}
        <Link href="/dashboard?view=sample&section=expenses">
          View sample expenses
        </Link>
        {expenses.length > 0 && (
          <a
            download
            href={"/api/v1/weddings/" + weddingId + "/exports/expenses?" + page}
          >
            Export CSV
          </a>
        )}
      </div>
      {panel && (
        <ExpenseDialog
          expense={expense}
          choices={choices}
          accountId={accountId}
          weddingId={weddingId}
          payer={payer}
          close={close}
          stale={
            !!expense && (!current || current.revision !== expense.revision)
          }
        />
      )}
    </section>
  );
}
