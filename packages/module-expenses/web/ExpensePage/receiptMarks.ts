import type { ExpenseReceiptField } from "../__generated__/graphql";
import { linesSum, receiptMismatchText, type Money } from "../expenseText";
import { t } from "../i18n";

import type { ExpenseValues } from "./expenseValues";
import { lineBoxNames, type ReceiptBoxName } from "./receiptBoxes";

/** Which filled fields still match the stored expense. */
export function receiptMarksHeld(
  baseline: ExpenseValues,
  values: ExpenseValues,
): {
  merchant: boolean;
  description: boolean;
  date: boolean;
  total: boolean;
  category: boolean;
  vat: boolean;
  currency: boolean;
} {
  const samePrices =
    values.foreign?.currency === baseline.foreign?.currency &&
    values.split === baseline.split &&
    values.lines.length === baseline.lines.length &&
    values.lines.every((line, index) => {
      const before = baseline.lines[index]!;
      return line.amount === before.amount && line.vatRate === before.vatRate;
    });
  const sameLines =
    samePrices &&
    values.lines.every((line, index) => {
      const before = baseline.lines[index]!;
      return line.categoryId === before.categoryId && line.description === before.description;
    });
  return {
    merchant: values.merchant === baseline.merchant,
    date: values.spendDate === baseline.spendDate,
    description: values.description === baseline.description,
    total: sameLines,
    category: sameLines,
    vat: samePrices,
    currency: JSON.stringify(values.foreign) === JSON.stringify(baseline.foreign),
  };
}

/** The receipt boxes still true of the values: one per field the reading filled, or line, that nobody changed since. */
export function receiptBoxFieldsHeld(
  baseline: ExpenseValues,
  values: ExpenseValues,
  marks: readonly ExpenseReceiptField[],
): ReceiptBoxName[] {
  const held = receiptMarksHeld(baseline, values);
  const boxes: [ReceiptBoxName, ExpenseReceiptField, boolean][] = [
    ["MERCHANT", "MERCHANT", held.merchant],
    ["DATE", "SPEND_DATE", held.date],
    ["TOTAL", "TOTAL", held.total],
    ["VAT", "VAT", held.vat],
    ["CURRENCY", "CURRENCY", held.currency],
  ];
  return [
    ...boxes.filter(([, mark, kept]) => kept && marks.includes(mark)).map(([field]) => field),
    ...lineBoxNames(baseline, values).filter((name) => name !== null),
  ];
}

/** No "From receipt" notes, for an expense nobody can correct any more. */
export const NO_MARKS = {
  description: null,
  merchant: null,
  date: null,
  total: null,
  category: null,
  vat: false,
  currency: null,
  any: false,
};

/** The "From receipt" notes of the fields a reading filled and nobody changed since. */
export function receiptNotes(
  values: ExpenseValues,
  baseline: ExpenseValues,
  marks: readonly ExpenseReceiptField[],
  receiptTotal: Money | null,
  currency: string,
) {
  const held = receiptMarksHeld(baseline, values);
  const fromReceipt = (field: ExpenseReceiptField, same: boolean) =>
    same && marks.includes(field) ? t("expense.fromReceipt") : null;
  const notes = {
    description: fromReceipt("DESCRIPTION", held.description),
    merchant: fromReceipt("MERCHANT", held.merchant),
    date: fromReceipt("SPEND_DATE", held.date),
    total: fromReceipt("TOTAL", held.total),
    category: fromReceipt("CATEGORY", held.category),
    vat: held.vat && marks.includes("VAT"),
    currency: fromReceipt("CURRENCY", held.currency),
  };
  // Only company VAT is stored. Show a single rate on the original currency total.
  const sum = linesSum(values.lines, currency, notes.vat || values.foreign ? "receipt" : "line");
  if (sum && held.vat && baseline.savedVat?.currency === currency) sum.vat = baseline.savedVat;
  return {
    ...notes,
    sum,
    any: Object.values(notes).some(Boolean),
    mismatch: receiptMismatchText(receiptTotal, sum?.total ?? null),
  };
}
