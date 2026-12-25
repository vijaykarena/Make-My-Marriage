export const maxPaise = 10_000_000_000;
export function parseRupees(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return paise <= maxPaise ? paise : null;
}
const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
export function money(paise: number) {
  return currency.format(paise / 100);
}
export function balance(amountPaise: number, paidPaise: number) {
  return { amountPaise, paidPaise, outstandingPaise: amountPaise - paidPaise };
}
export type Totals = ReturnType<typeof balance>;
export function paymentStatus({ amountPaise, paidPaise }: Totals) {
  if (amountPaise === paidPaise) return "PAID";
  return paidPaise === 0 ? "UNPAID" : "PARTIAL";
}
export function totals(items: Totals[]) {
  return balance(
    items.reduce((sum, item) => sum + item.amountPaise, 0),
    items.reduce((sum, item) => sum + item.paidPaise, 0),
  );
}
export const categories = [
  "Venue",
  "Catering",
  "Décor",
  "Photography",
  "Clothing",
  "Jewellery",
  "Music",
  "Travel",
  "Accommodation",
  "Invitations",
  "Gifts",
  "Other",
];
export function categoryKey(label: string) {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}
export const methods = {
  CASH: "Cash",
  UPI: "UPI",
  BANK_TRANSFER: "Bank transfer",
  CARD: "Card",
  OTHER: "Other",
};
export const kinds = {
  ADVANCE: "Advance",
  INSTALLMENT: "Installment",
  OTHER: "Other",
};
export const statuses = ["UNPAID", "PARTIAL", "PAID"] as const;
export type Option = { id: string; name: string; cancelled?: boolean };
