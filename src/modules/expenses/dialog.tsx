import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { displayDate } from "../wedding/utils";
import { kinds, methods, money, type Option } from "./money";
import { ExpenseForm, PaymentForm } from "./forms";
import type { Choices } from "./queries";
import type { ExpenseView, Payment } from "./service";

type Props = {
  expense?: ExpenseView;
  choices: Choices;
  accountId: string;
  weddingId: string;
  payer: string;
  close: (message?: string) => void;
  stale: boolean;
};
const errors: Record<string, string> = {
  PAYMENT_EXCEEDS_BALANCE: "This payment exceeds the remaining balance.",
  AMOUNT_BELOW_PAID:
    "Correct the recorded payments before reducing the expense.",
  PAYMENT_LIMIT: "An expense can have up to 100 payments.",
  INVALID_EVENT: "Choose an available ceremony.",
  INVALID_VENDOR: "Choose a saved vendor.",
  STALE_REVISION:
    "This expense changed. Close this window to see the latest amounts.",
  INVALID_INPUT: "Check the amounts, dates and required details.",
};
export function ExpenseDialog({
  expense,
  choices,
  accountId,
  weddingId,
  payer,
  close,
  stale,
}: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const retry = useRef<{ request: string; key: string } | null>(null);
  const [mode, setMode] = useState<
    "details" | "edit" | "payment" | "remove" | "delete"
  >(expense ? "details" : "edit");
  const [payment, setPayment] = useState<Payment>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedVendors, setVendors] = useState<Option[]>([]);
  const vendors = [
    ...choices.vendors,
    ...savedVendors.filter(
      (item) => !choices.vendors.some((v) => v.id === item.id),
    ),
  ];
  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const title = {
    details: expense?.title,
    edit: expense ? "Edit expense" : "Add expense",
    payment: payment ? "Edit payment" : "Add payment",
    remove: "Remove payment?",
    delete: "Delete expense?",
  }[mode];
  const root = "/api/v1/weddings/" + weddingId + "/expenses";
  const path = expense ? root + "/" + expense.id : root;
  const paymentPath = path + "/payments" + (payment ? "/" + payment.id : "");
  function switchMode(next: typeof mode, item?: Payment) {
    setError("");
    setPayment(item);
    setMode(next);
  }
  async function send(
    url: string,
    method: string,
    body: object,
    message?: string,
  ) {
    setBusy(true);
    setError("");
    try {
      const payload = JSON.stringify(body);
      const request = method + url + payload;
      if (retry.current?.request !== request)
        retry.current = { request, key: crypto.randomUUID() };
      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-Expected-Account-Id": accountId,
          "Idempotency-Key": retry.current.key,
        },
        body: payload,
      });
      const { data, error: failure } =
        response.status === 204 ? {} : await response.json();
      if (
        response.status === 401 ||
        response.status === 410 ||
        failure?.code === "ACCOUNT_CHANGED"
      ) {
        window.location.replace("/dashboard");
        return;
      }
      if (!response.ok) {
        setError(
          errors[failure.code] ?? "Couldn’t save these changes. Try again.",
        );
        return;
      }
      retry.current = null;
      if (message) close(message);
      return data;
    } catch {
      setError(
        "Couldn’t reach the server. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const revision = { expectedRevision: expense?.revision };
  const event = choices.events.find((item) => item.id === expense?.eventId);
  const vendor = vendors.find((item) => item.id === expense?.vendorId);
  return (
    <dialog
      className="expense-dialog"
      ref={modal}
      aria-labelledby="expense-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="expense-row">
        <h2 id="expense-title">{title}</h2>
        <button disabled={busy} aria-label="Close" onClick={() => close()}>
          <X size={20} />
        </button>
      </div>
      {stale ? (
        <p role="alert">
          This expense changed. Close this window to see the latest amounts.
        </p>
      ) : mode === "edit" ? (
        <ExpenseForm
          expense={expense}
          choices={{ ...choices, vendors }}
          busy={busy}
          error={setError}
          save={(body) =>
            send(
              path,
              expense ? "PATCH" : "POST",
              { ...body, ...revision },
              expense ? "Expense updated." : "Expense created.",
            )
          }
          addVendor={async (name, category) => {
            const data = await send(root + "/vendors", "POST", {
              name,
              category,
            });
            if (data)
              setVendors((items) => [
                ...items.filter((v) => v.id !== data.id),
                data,
              ]);
            return data?.id;
          }}
        />
      ) : mode === "payment" && expense ? (
        <PaymentForm
          expense={expense}
          payment={payment}
          payer={payer}
          busy={busy}
          error={setError}
          save={(body) =>
            send(
              paymentPath,
              payment ? "PATCH" : "POST",
              { ...body, ...revision },
              payment ? "Payment updated." : "Payment recorded.",
            )
          }
        />
      ) : mode === "delete" || mode === "remove" ? (
        <>
          <p>
            {mode === "delete"
              ? "Delete this expense and all its recorded payments permanently?"
              : "Remove " +
                money(payment!.amountPaise) +
                " paid by " +
                payment!.payerName +
                "? The outstanding balance will increase."}
          </p>
          <div className="expense-actions">
            <button disabled={busy} onClick={() => switchMode("details")}>
              Go back
            </button>
            <button
              className="expense-primary"
              disabled={busy}
              onClick={() =>
                send(
                  mode === "delete" ? path : paymentPath,
                  "DELETE",
                  { ...revision, confirm: true },
                  mode === "delete" ? "Expense deleted." : "Payment removed.",
                )
              }
            >
              {mode === "delete" ? "Confirm deletion" : "Confirm removal"}
            </button>
          </div>
        </>
      ) : (
        expense && (
          <>
            <p>
              {expense.category} · {displayDate(expense.expenseDate)} ·{" "}
              {expense.paymentStatus.toLowerCase()}
            </p>
            <p>
              {money(expense.amountPaise)} total · {money(expense.paidPaise)}{" "}
              paid · {money(expense.outstandingPaise)} outstanding
            </p>
            {expense.dueAt && <p>Due {displayDate(expense.dueAt)}</p>}
            {event && (
              <p>
                {event.name}
                {event.cancelled && " · Cancelled"}
              </p>
            )}
            {vendor && <p>Vendor · {vendor.name}</p>}
            {expense.receiptReference && (
              <p>Receipt · {expense.receiptReference}</p>
            )}
            {expense.notes && <p>{expense.notes}</p>}
            <div className="expense-actions">
              <button onClick={() => switchMode("edit")}>Edit expense</button>
              <button onClick={() => switchMode("delete")}>
                Delete expense
              </button>
            </div>
            <div className="expense-row">
              <h3>Payments</h3>
              {expense.outstandingPaise > 0 &&
                expense.payments.length < 100 && (
                  <button
                    className="expense-primary"
                    onClick={() => switchMode("payment")}
                  >
                    Add payment
                  </button>
                )}
            </div>
            {expense.payments.length === 0 && <p>No payments recorded.</p>}
            {expense.payments.map((item) => (
              <article className="expense-payment" key={item.id}>
                <strong>
                  {money(item.amountPaise)} · {kinds[item.kind]}
                </strong>
                <p>
                  {displayDate(item.paymentDate)} · {item.payerName} ·{" "}
                  {methods[item.method]}
                </p>
                {item.notes && <p>{item.notes}</p>}
                <div className="expense-actions">
                  <button onClick={() => switchMode("payment", item)}>
                    Edit payment
                  </button>
                  <button onClick={() => switchMode("remove", item)}>
                    Remove payment
                  </button>
                </div>
              </article>
            ))}
          </>
        )
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
