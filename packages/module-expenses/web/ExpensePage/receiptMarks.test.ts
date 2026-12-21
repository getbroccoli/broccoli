import { expect, it } from "vitest";

import { receiptBoxFieldsHeld, receiptMarksHeld } from "./receiptMarks";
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

it("keeps the boxes of fields nobody changed and drops the total's after an amount edit", () => {
  const before = baseline();
  const line = before.lines[0];
  if (!line) throw new Error("missing line");
  const after = { ...before, lines: [{ ...line, amount: "12.00" }] };

  expect(receiptBoxFieldsHeld(before, after)).toEqual(["MERCHANT", "DATE", "CURRENCY"]);
});
