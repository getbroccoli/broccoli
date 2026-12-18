import { expect, it } from "vitest";

import {
  categoryText,
  claimMoney,
  claimTitle,
  emptyExpensesText,
  expenseName,
  linesSum,
  receiptMismatchText,
  saveFailureText,
  selectedTotal,
  submittedDay,
} from "./expenseText";

it("adds up lines and the VAT their gross amounts hold", () => {
  const lines = [
    { amount: "96.00", vatRate: "STANDARD_20" },
    { amount: "12", vatRate: "ZERO_RATED" },
  ] as const;

  expect(linesSum(lines, "GBP")).toEqual({
    total: { minor: "10800", currency: "GBP" },
    vat: { minor: "1600", currency: "GBP" },
  });
});

it("rounds half a penny of VAT up, as the server does", () => {
  expect(linesSum([{ amount: "0.21", vatRate: "REDUCED_5" }], "GBP")?.vat.minor).toBe("1");
});

it.each(["", "abc", "1.234", "0", "-5"])("has no sum while an amount reads %j", (amount) => {
  expect(linesSum([{ amount, vatRate: "NO_VAT" }], "GBP")).toBeNull();
});

it("adds up the selected expenses only", () => {
  const rows = [
    { id: "a", total: { minor: "5430", currency: "GBP" } },
    { id: "b", total: { minor: "680", currency: "GBP" } },
    { id: "c", total: { minor: "999", currency: "GBP" } },
  ];

  expect(selectedTotal(rows, new Set(["a", "b"]))).toEqual({ minor: "6110", currency: "GBP" });
  expect(selectedTotal(rows, new Set())).toBeNull();
});

it("splits a decided claim into what was submitted, rejected and is to pay", () => {
  const claim = {
    status: "TO_PAY",
    submittedTotal: { minor: "21460", currency: "GBP" },
    total: { minor: "18640", currency: "GBP" },
  };

  expect(claimMoney(claim)).toEqual({
    submitted: { minor: "21460", currency: "GBP" },
    rejected: { minor: "2820", currency: "GBP" },
    toPay: { minor: "18640", currency: "GBP" },
  });
});

it("has only the submitted total before a claim is decided", () => {
  const total = { minor: "2140", currency: "GBP" };

  expect(claimMoney({ status: "WITHDRAWN", submittedTotal: total, total })).toEqual({
    submitted: total,
  });
});

it("leaves out the rejected total when nothing was rejected", () => {
  const total = { minor: "2023", currency: "GBP" };

  expect(claimMoney({ status: "TO_PAY", submittedTotal: total, total })).toEqual({
    submitted: total,
    toPay: total,
  });
});

it("names each category of an expense once, in line order", () => {
  const lines = [
    { category: { name: "Accommodation" } },
    { category: { name: "Meals" } },
    { category: { name: "Accommodation" } },
  ];

  expect(categoryText(lines)).toBe("Accommodation, Meals");
});

it("titles a claim by its title, or by its submission date without one", () => {
  expect(claimTitle({ title: "Leeds trip", submittedAt: "2026-12-09T17:30:00Z" })).toBe(
    "Leeds trip",
  );
  expect(claimTitle({ title: null, submittedAt: "2026-12-09T17:30:00Z" })).toBe(
    "Claim of Wed 9 Dec",
  );
});

it("dates a claim by its London day, not its UTC one", () => {
  expect(submittedDay("2026-06-01T23:30:00Z")).toBe("Tue 2 Jun");
  expect(claimTitle({ title: null, submittedAt: "2026-06-01T23:30:00Z" })).toBe(
    "Claim of Tue 2 Jun",
  );
});

it("says every expense is claimed only to someone who has expenses", () => {
  expect(emptyExpensesText({ showAll: false, hasExpenses: true })).toBe(
    "Every expense is claimed.",
  );
  expect(emptyExpensesText({ showAll: false, hasExpenses: false })).toBe(
    "No expenses yet. Add one with New.",
  );
  expect(emptyExpensesText({ showAll: true, hasExpenses: true })).toBe(
    "No expenses yet. Add one with New.",
  );
});

it("explains a refused amount or date by its field", () => {
  const refused = (field: string, code: string) => ({
    message: "The input is invalid.",
    fields: [{ field, code }],
  });

  expect(saveFailureText(refused("lines.0.amount", "positive"))).toBe(
    "Each amount is a number above 0, such as 12.50.",
  );
  expect(saveFailureText(refused("spendDate", "in_future"))).toBe("The date can’t be after today.");
});

it("falls back to the error's message for any other refusal", () => {
  expect(saveFailureText({ message: "This expense waits in a claim; withdraw it first." })).toBe(
    "This expense waits in a claim; withdraw it first.",
  );
  expect(saveFailureText(null)).toBeUndefined();
});

it("calls a line without a category Mileage", () => {
  expect(categoryText([{ category: null }])).toBe("Mileage");
});

it("names a mileage expense by its whole miles", () => {
  expect(expenseName({ merchant: null, miles: "38.0" })).toBe("Mileage · 38 miles");
});

it("keeps a decimal of a mileage expense's miles", () => {
  expect(expenseName({ merchant: null, miles: "38.5" })).toBe("Mileage · 38.5 miles");
});

it("names a receipt by its merchant", () => {
  expect(expenseName({ merchant: "Pret", miles: null })).toBe("Pret");
});

it("names an expense reading its receipt before a merchant appears", () => {
  expect(expenseName({ merchant: null, miles: null, readingReceipt: true })).toBe(
    "Reading receipt…",
  );
});

it("names a pending receipt by its merchant while it reads", () => {
  expect(expenseName({ merchant: "Pret", miles: null, readingReceipt: true })).toBe("Pret");
});

it("warns when the receipt total differs from the expense total", () => {
  expect(
    receiptMismatchText({ minor: "18000", currency: "GBP" }, { minor: "15000", currency: "GBP" }),
  ).toBe(
    "The receipt says £180.00, the total is £150.00. Split it if part is personal, or check the total.",
  );
});

it.each([
  ["equal amounts", { minor: "18000", currency: "GBP" }, { minor: "18000", currency: "GBP" }],
  ["no receipt", null, { minor: "15000", currency: "GBP" }],
  ["no total", { minor: "18000", currency: "GBP" }, null],
  [
    "different currencies",
    { minor: "18000", currency: "EUR" },
    { minor: "15000", currency: "GBP" },
  ],
] as const)("has no receipt mismatch for %s", (_case, receipt, total) => {
  expect(receiptMismatchText(receipt, total)).toBeNull();
});
