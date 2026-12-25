import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { paidClaimFacts, paidSummary, paymentMethodLabel, shownBankAccount } from "./payText";

// A day of another year reads differently, so the year stands still.
beforeAll(() => {
  vi.useFakeTimers({ now: new Date("2026-12-24T12:00:00Z"), toFake: ["Date"] });
});
afterAll(() => {
  vi.useRealTimers();
});

test("a saved account shows the sort code in pairs and the full number", () => {
  expect(shownBankAccount("201575", "31261234")).toBe("20-15-75 · 31261234");
  expect(shownBankAccount("404784", "70881122")).toBe("40-47-84 · 70881122");
});

test("a payment reads as its day and method", () => {
  expect(paymentMethodLabel("PAYROLL")).toBe("Payroll");
  expect(paidSummary("2026-12-12", "BANK_TRANSFER")).toBe("Sat 12 Dec · Bank transfer");
  expect(paidSummary("2026-12-08", "PAYROLL")).toBe("Tue 8 Dec · Payroll");
});

test("a payment with a reference names it after the method", () => {
  expect(paidSummary("2026-12-18", "BANK_TRANSFER", "ACME-EXP-18DEC")).toBe(
    "Fri 18 Dec · Bank transfer · ACME-EXP-18DEC",
  );
});

test("a payment without a reference leaves it out", () => {
  expect(paidSummary("2026-12-18", "BANK_TRANSFER", null)).toBe("Fri 18 Dec · Bank transfer");
  expect(paidSummary("2026-12-18", "OTHER", "")).toBe("Fri 18 Dec · Other");
});

test("a paid claim lists its London day, method and reference", () => {
  expect(
    paidClaimFacts({
      status: "PAID",
      paidOn: "2026-12-18",
      paymentMethod: "BANK_TRANSFER",
      paymentReference: "ACME-EXP-18DEC",
    }),
  ).toEqual({
    paidOn: "Fri 18 Dec",
    method: "Bank transfer",
    reference: "ACME-EXP-18DEC",
  });
});

test("a paid claim without a reference lists none", () => {
  expect(
    paidClaimFacts({
      status: "PAID",
      paidOn: "2026-12-18",
      paymentMethod: "PAYROLL",
      paymentReference: null,
    }),
  ).toEqual({ paidOn: "Fri 18 Dec", method: "Payroll", reference: null });
});

test("a claim that is not paid lists no payment", () => {
  expect(
    paidClaimFacts({
      status: "TO_PAY",
      paidOn: null,
      paymentMethod: null,
      paymentReference: null,
    }),
  ).toBeNull();
});
