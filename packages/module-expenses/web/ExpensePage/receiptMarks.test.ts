import { expect, it } from "vitest";

import type { ExpenseReceiptField } from "../__generated__/graphql";

import { receiptBoxFieldsHeld, receiptMarksHeld, receiptNotes } from "./receiptMarks";
import { newValues } from "./expenseValues";

function baseline() {
  const values = newValues("2026-12-10");
  const line = values.lines[0];
  if (!line) throw new Error("missing line");
  return {
    ...values,
    merchant: "Pret",
    lines: [{ ...line, categoryId: "meals", amount: "11.40", vatRate: "STANDARD_20" as const }],
  };
}

it("holds every receipt mark when the values are unchanged", () => {
  const marks = receiptMarksHeld(baseline(), baseline());

  expect(marks.merchant).toBe(true);
  expect(marks.date).toBe(true);
  expect(marks.total).toBe(true);
  expect(marks.category).toBe(true);
  expect(marks.vat).toBe(true);
  expect(marks.currency).toBe(true);
});

it("holds merchant and date but releases total, category and vat when the amount changes", () => {
  const before = baseline();
  const line = before.lines[0];
  if (!line) throw new Error("missing line");
  const after = {
    ...before,
    lines: [{ ...line, amount: "12.00" }],
  };

  const marks = receiptMarksHeld(before, after);

  expect(marks.merchant).toBe(true);
  expect(marks.date).toBe(true);
  expect(marks.total).toBe(false);
  expect(marks.category).toBe(false);
  expect(marks.vat).toBe(false);
});

it("releases total, category and vat when the expense is split into two lines", () => {
  const before = baseline();
  const line = before.lines[0];
  if (!line) throw new Error("missing line");
  const after = {
    ...before,
    split: true,
    lines: [line, { ...line, categoryId: "", amount: "", description: "" }],
  };

  const marks = receiptMarksHeld(before, after);

  expect(marks.total).toBe(false);
  expect(marks.category).toBe(false);
  expect(marks.vat).toBe(false);
});

const ALL_MARKS: ExpenseReceiptField[] = ["MERCHANT", "SPEND_DATE", "TOTAL", "VAT", "CURRENCY"];

it("keeps the boxes of fields nobody changed and drops the total's after an amount edit", () => {
  const before = baseline();
  const line = before.lines[0];
  if (!line) throw new Error("missing line");
  const after = { ...before, lines: [{ ...line, amount: "12.00" }] };

  expect(receiptBoxFieldsHeld(before, after, ALL_MARKS)).toEqual(["MERCHANT", "DATE", "CURRENCY"]);
});

it("draws no total box once a corrected total was saved and its mark is gone", () => {
  const saved = baseline();

  const marks = ALL_MARKS.filter((mark) => mark !== "TOTAL");

  expect(receiptBoxFieldsHeld(saved, saved, marks)).not.toContain("TOTAL");
});

it("draws no merchant box for a merchant typed before the reading", () => {
  const typed = baseline();

  const marks = ALL_MARKS.filter((mark) => mark !== "MERCHANT");

  expect(receiptBoxFieldsHeld(typed, typed, marks)).not.toContain("MERCHANT");
});

it("releases the order number when the person edits the expense description", () => {
  const before = { ...baseline(), description: "123" };
  const after = { ...before, description: "Team lunch" };

  expect(receiptMarksHeld(before, after).description).toBe(false);
});

it("keeps the receipt VAT when only an item description changes", () => {
  const before = baseline();
  const after = { ...before, lines: before.lines.map((line) => ({ ...line, description: "Tea" })) };

  expect(receiptMarksHeld(before, after)).toMatchObject({ total: false, vat: true });
});

it("shows saved VAT on unchanged lines even after the receipt is removed", () => {
  const values = {
    ...baseline(),
    split: true,
    savedVat: { minor: "190", currency: "GBP" },
    lines: ["9.99", "1.41"].map((amount) => ({ ...baseline().lines[0]!, amount })),
  };

  expect(receiptNotes(values, values, [], null, "GBP").sum?.vat).toEqual(values.savedVat);
});

it("keeps the original currency VAT after removing a foreign receipt", () => {
  const values = {
    ...baseline(),
    split: true,
    foreign: { currency: "GBP", source: "ECB_DAILY" as const, rate: "1.1975", charged: "150.20" },
    savedVat: { minor: "2503", currency: "EUR" },
    lines: ["34.99", "31.98", "27.50", "17.97", "8.99", "3.99"].map((amount) => ({
      ...baseline().lines[0]!,
      amount,
    })),
  };

  expect(receiptNotes(values, values, [], null, "GBP").sum?.vat).toEqual({
    minor: "2090",
    currency: "GBP",
  });
});

it("recalculates VAT when the amount switches to the company currency", () => {
  const before = {
    ...baseline(),
    foreign: { currency: "EUR", source: "ECB_DAILY" as const, rate: "0.8500", charged: "9.69" },
    savedVat: { minor: "162", currency: "GBP" },
  };

  const notes = receiptNotes(baseline(), before, ["VAT"], null, "GBP");

  expect(notes.sum?.vat.minor).toBe("190");
  expect(notes.vat).toBe(false);
});
