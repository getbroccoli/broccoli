import { expect, it } from "vitest";

import {
  categoryText,
  claimMoney,
  claimTitle,
  emptyExpensesText,
  expenseCategories,
  expenseName,
  invalidPerDiemTimes,
  linesSum,
  quoteFailureText,
  receiptMismatchText,
  saveFailureText,
  submittedDay,
  subtotalsText,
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

// The same cases as src/domain/expenseLines.test.ts: change both together.
const VAT_CASES = [
  ["180.00", "STANDARD_20", "3000"],
  ["0.03", "STANDARD_20", "1"],
  ["0.02", "STANDARD_20", "0"],
  ["0.21", "REDUCED_5", "1"],
  ["45.20", "ZERO_RATED", "0"],
  ["45.20", "NO_VAT", "0"],
] as const;

it.each(VAT_CASES)("finds the VAT inside %s at %s: %s", (amount, vatRate, vat) => {
  expect(linesSum([{ amount, vatRate }], "GBP")?.vat.minor).toBe(vat);
});

it.each(["", "abc", "1.234", "0", "-5"])("has no sum while an amount reads %j", (amount) => {
  expect(linesSum([{ amount, vatRate: "NO_VAT" }], "GBP")).toBeNull();
});

it("adds up amounts, with a subtotal for each currency", () => {
  const pounds = [
    { minor: "5430", currency: "GBP" },
    { minor: "680", currency: "GBP" },
  ];

  expect(subtotalsText(pounds)).toBe("£61.10");
  expect(subtotalsText([...pounds, { minor: "800", currency: "EUR" }])).toBe("£61.10 + €8.00");
  expect(subtotalsText([])).toBe("");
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

it("shows what a paid claim paid, not that it is still to pay", () => {
  const claim = {
    status: "PAID",
    submittedTotal: { minor: "15671", currency: "GBP" },
    total: { minor: "14200", currency: "GBP" },
  };

  expect(claimMoney(claim)).toEqual({
    submitted: { minor: "15671", currency: "GBP" },
    rejected: { minor: "1471", currency: "GBP" },
    paid: { minor: "14200", currency: "GBP" },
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
    "Claim of 9 Dec 2026",
  );
});

it("dates a claim by its London day, not its UTC one", () => {
  expect(submittedDay("2026-06-01T23:30:00Z")).toBe("2 Jun 2026");
  expect(claimTitle({ title: null, submittedAt: "2026-06-01T23:30:00Z" })).toBe(
    "Claim of 2 Jun 2026",
  );
});

it("says every expense is claimed only to someone who has expenses", () => {
  expect(emptyExpensesText({ showAll: false, hasExpenses: true, canRecord: true })).toBe(
    "Every expense is claimed.",
  );
  expect(emptyExpensesText({ showAll: false, hasExpenses: false, canRecord: true })).toBe(
    "No expenses yet. Add one with New expense.",
  );
  expect(emptyExpensesText({ showAll: true, hasExpenses: true, canRecord: true })).toBe(
    "No expenses yet. Add one with New expense.",
  );
  expect(emptyExpensesText({ showAll: false, hasExpenses: true, canRecord: false })).toBe(
    "No expenses to show.",
  );
});

it("explains a refused amount or date by its field", () => {
  const refused = (field: string, code: string) => ({
    message: "The input is invalid.",
    fields: [{ field, code }],
  });

  expect(saveFailureText(refused("lines.0.amount", "positive"))).toBe(
    "Each amount is a number above 0, without commas or extra decimals, such as 12.50.",
  );
  expect(saveFailureText(refused("lines.0.original", "invalid"))).toBe(
    "Check the amount in the other currency: a number above 0, without commas or extra decimals.",
  );
  expect(saveFailureText(refused("chargedTotal", "invalid"))).toBe(
    "Check what your card charged: a number above 0, without commas or extra decimals.",
  );
  expect(saveFailureText(refused("rate", "invalid"))).toBe(
    "Check the exchange rate: it is a number above 0, such as 0.85.",
  );
  expect(saveFailureText(refused("spendDate", "in_future"))).toBe("The date can’t be after today.");
  expect(saveFailureText(refused("merchant", "required"))).toBe("An expense needs a merchant.");
});

it("explains a refused company setting by its field", () => {
  const refused = (field: string) => ({
    message: "The input is invalid.",
    fields: [{ field, code: "invalid" }],
  });

  expect(saveFailureText(refused("receiptRequiredAbove"))).toBe(
    "Check “Receipt required above”: a number of 0 or more, without commas, currency signs or extra decimals.",
  );
  expect(saveFailureText(refused("maxSpendAgeDays"))).toBe(
    "Enter a whole number of days up to 3650, such as 90.",
  );
  expect(saveFailureText(refused("fullDayMinor"))).toBe("One of these rates is too high.");
  expect(saveFailureText(refused("ukLateMinor"))).toBe("One of these rates is too high.");
});

it.each([
  ["returnAt", "before_leave", "Return has to be after Leave."],
  ["returnAt", "too_long", "A trip lasts at most 31 days."],
  ["returnAt", "amount", "This trip pays nothing. Check the times and meals."],
  ["returnAt", "in_future", "Leave and Return can’t be after today."],
  ["leaveAt", "rate", "There is no exchange rate for the Leave date yet."],
])("explains a refused per diem %s (%s)", (field, code, text) => {
  expect(saveFailureText({ message: "The input is invalid.", fields: [{ field, code }] })).toBe(
    text,
  );
});

it.each([
  ["leaveAt", "invalid", true],
  ["leaveAt", "rate", false],
  ["placeId", "invalid", false],
] as const)(
  "marks missing trip dates for %s (%s) only when times are invalid",
  (field, code, marked) => {
    const refusal = { message: "Invalid input", fields: [{ field, code }] };

    expect(invalidPerDiemTimes(refusal)).toBe(marked);
  },
);

it("explains a refused per diem quote by its field", () => {
  const error = {
    message: "The input is invalid.",
    errors: [
      {
        extensions: {
          code: "INVALID_INPUT",
          fieldErrors: [{ field: "returnAt", code: "before_leave" }],
        },
      },
    ],
  };

  expect(quoteFailureText(error)).toBe("Return has to be after Leave.");
  expect(quoteFailureText({ message: "Failed to fetch" })).toBe("Failed to fetch");
});

it("falls back to the error's message for any other refusal", () => {
  expect(saveFailureText({ message: "This expense waits in a claim; withdraw it first." })).toBe(
    "This expense waits in a claim; withdraw it first.",
  );
  expect(saveFailureText(null)).toBeUndefined();
});

it.each([
  ["claimIds", "Mark at most 50 claims paid at a time."],
  ["expenseIds", "Claim at most 100 expenses at a time."],
])("names the limit when too many %s are picked", (field, text) => {
  expect(
    saveFailureText({ message: "The input is invalid.", fields: [{ field, code: "too_many" }] }),
  ).toBe(text);
});

it("calls a line without a category Mileage", () => {
  expect(categoryText([{ category: null }])).toBe("Mileage");
});

it("names a mileage expense by its whole miles and where it went", () => {
  const mileage = { miles: "38.0", destination: "York", returnJourney: false };

  expect(expenseName({ ...receipt, kind: "MILEAGE", mileage })).toBe("Mileage · 38 miles to York");
});

it("keeps a decimal of a return journey's miles", () => {
  const mileage = { miles: "38.5", destination: "York", returnJourney: true };

  expect(expenseName({ ...receipt, kind: "MILEAGE", mileage })).toBe(
    "Mileage · 38.5 miles to York and back",
  );
});

it("names a receipt by its merchant", () => {
  expect(expenseName({ ...receipt, merchant: "Pret" })).toBe("Pret");
});

it("names an expense reading its receipt before a merchant appears", () => {
  expect(expenseName({ ...receipt, readingReceipt: true })).toBe("Reading receipt…");
});

it("names a receipt read without a merchant a receipt draft", () => {
  expect(expenseName(receipt)).toBe("Receipt draft");
});

it("names a pending receipt by its merchant while it reads", () => {
  expect(expenseName({ ...receipt, merchant: "Pret", readingReceipt: true })).toBe("Pret");
});

it("names a per diem by its description", () => {
  const perDiem = { ...receipt, kind: "PER_DIEM" } as const;

  expect(expenseName({ ...perDiem, description: "Client visit" })).toBe("Per diem · Client visit");
  expect(expenseName(perDiem)).toBe("Per diem");
});

it("gives a per diem the category Per diem", () => {
  expect(expenseCategories({ kind: "PER_DIEM", lines: [{ category: null }] })).toBe("Per diem");
});

it("names the categories of a receipt that waits for an exchange rate", () => {
  const waiting = {
    kind: "RECEIPT",
    lines: [],
    unconverted: {
      lines: [
        { category: { name: "Accommodation" } },
        { category: { name: "Meals" } },
        { category: null },
        { category: { name: "Accommodation" } },
      ],
    },
  } as const;

  expect(expenseCategories(waiting)).toBe("Accommodation, Meals");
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

const receipt = {
  kind: "RECEIPT",
  merchant: null,
  description: null,
  mileage: null,
} as const;

it("rounds VAT once for the single rate read from a receipt", () => {
  const lines = [
    { amount: "9.99", vatRate: "STANDARD_20" },
    { amount: "1.41", vatRate: "STANDARD_20" },
  ] as const;

  expect(linesSum(lines, "GBP", "receipt")?.vat.minor).toBe("190");
});
