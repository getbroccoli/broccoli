import { expect, test } from "vitest";

import { paidClaimFacts, paidSummary, paymentMethodLabel, shownBankAccount } from "./payText";

test("a saved account shows the sort code in pairs and the full number", () => {
  expect(shownBankAccount("201575", "31261234")).toBe("20-15-75 · 31261234");
  expect(shownBankAccount("404784", "70881122")).toBe("40-47-84 · 70881122");
});

test("a payment reads as its day and method", () => {
  expect(paymentMethodLabel("PAYROLL")).toBe("Payroll");
  expect(paidSummary("2026-12-12", "BANK_TRANSFER")).toBe("12 Dec 2026 · Bank transfer");
  expect(paidSummary("2026-12-08", "PAYROLL")).toBe("8 Dec 2026 · Payroll");
});

test("a payment with a reference names it after the method", () => {
  expect(paidSummary("2026-12-18", "BANK_TRANSFER", "ACME-EXP-18DEC")).toBe(
    "18 Dec 2026 · Bank transfer · ACME-EXP-18DEC",
  );
});

test("a payment without a reference leaves it out", () => {
  expect(paidSummary("2026-12-18", "BANK_TRANSFER", null)).toBe("18 Dec 2026 · Bank transfer");
  expect(paidSummary("2026-12-18", "OTHER", "")).toBe("18 Dec 2026 · Other");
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
    paidOn: "18 Dec 2026",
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
  ).toEqual({ paidOn: "18 Dec 2026", method: "Payroll", reference: null });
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
