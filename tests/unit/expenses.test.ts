import { describe, expect, it } from "vitest";
import {
  balance,
  parseRupees,
  paymentStatus,
  money,
  totals,
} from "@/modules/expenses/money";

describe("INR expense calculations", () => {
  it("preserves paise and formats Indian digit groups", () => {
    expect(parseRupees("0.01")).toBe(1);
    expect(parseRupees("80000.5")).toBe(8000050);
    expect(parseRupees("100000000")).toBe(10000000000);
    expect(money(123456789)).toBe("₹12,34,567.89");
  });
  it("rejects amounts that require rounding or exceed the supported range", () => {
    for (const value of ["0.001", "-1", "1e3", "100000000.01", ""])
      expect(parseRupees(value)).toBeNull();
  });
  it("handles zero cost and totals without counting payments twice", () => {
    expect(paymentStatus(balance(0, 0))).toBe("PAID");
    expect(paymentStatus(balance(100, 0))).toBe("UNPAID");
    expect(paymentStatus(balance(100, 1))).toBe("PARTIAL");
    expect(totals([balance(100, 1), balance(10, 10)])).toEqual(
      balance(110, 11),
    );
  });
});
