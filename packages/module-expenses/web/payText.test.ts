import { expect, test } from "vitest";

import { paidSummary, paymentMethodLabel, shownBankAccount } from "./payText";

test("a saved account shows the sort code in pairs and the full number", () => {
  expect(shownBankAccount("201575", "31261234")).toBe("20-15-75 · 31261234");
  expect(shownBankAccount("404784", "70881122")).toBe("40-47-84 · 70881122");
});

test("a payment reads as its day and method", () => {
  expect(paymentMethodLabel("PAYROLL")).toBe("Payroll");
  expect(paidSummary("2026-12-12", "BANK_TRANSFER")).toBe("Sat 12 Dec · Bank transfer");
  expect(paidSummary("2026-12-08", "PAYROLL")).toBe("Tue 8 Dec · Payroll");
});
