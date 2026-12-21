import type { ExpenseReceiptField, ExpenseReceiptHighlightField } from "../__generated__/graphql";
import { linesSum, receiptMismatchText, type Money } from "../expenseText";
import { t } from "../i18n";

import type { ExpenseValues } from "./expenseValues";

/** Which filled fields still match the stored expense. A line edit or a split drops the three line marks together. */
export function receiptMarksHeld(
  baseline: ExpenseValues,
  values: ExpenseValues,
): {
  merchant: boolean;
  date: boolean;
  total: boolean;
  category: boolean;
  vat: boolean;
  currency: boolean;
} {
  const line = lineEdited(baseline, values);
  return {
    merchant: values.merchant === baseline.merchant,
    date: values.spendDate === baseline.spendDate,
    total: !line,
    category: !line,
    vat: !line,
    currency: JSON.stringify(values.foreign) === JSON.stringify(baseline.foreign),
  };
}

/** The receipt boxes still true of the values: one per field the reading filled and nobody changed since. */
export function receiptBoxFieldsHeld(
  baseline: ExpenseValues,
  values: ExpenseValues,
  marks: readonly ExpenseReceiptField[],
): ExpenseReceiptHighlightField[] {
  const held = receiptMarksHeld(baseline, values);
  const boxes: [ExpenseReceiptHighlightField, ExpenseReceiptField, boolean][] = [
    ["MERCHANT", "MERCHANT", held.merchant],
    ["DATE", "SPEND_DATE", held.date],
    ["TOTAL", "TOTAL", held.total],
    ["VAT", "VAT", held.vat],
    ["CURRENCY", "CURRENCY", held.currency],
  ];
  return boxes.filter(([, mark, kept]) => kept && marks.includes(mark)).map(([field]) => field);
}

/** A change to the amount, the category, the VAT rate, the split, or the number of lines. Description text is not one. */
function lineEdited(baseline: ExpenseValues, values: ExpenseValues): boolean {
  if (values.split !== baseline.split || values.lines.length !== baseline.lines.length) return true;
  return values.lines.some((line, index) => {
    const before = baseline.lines[index];
    return (
      !before ||
      line.amount !== before.amount ||
      line.categoryId !== before.categoryId ||
      line.vatRate !== before.vatRate
    );
  });
}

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
  const live = linesSum(values.lines, currency)?.total ?? null;
  const notes = {
    merchant: fromReceipt("MERCHANT", held.merchant),
    date: fromReceipt("SPEND_DATE", held.date),
    total: fromReceipt("TOTAL", held.total),
    category: fromReceipt("CATEGORY", held.category),
    vat: held.vat && marks.includes("VAT"),
    currency: fromReceipt("CURRENCY", held.currency),
  };
  return {
    ...notes,
    any: Object.values(notes).some(Boolean),
    mismatch: receiptMismatchText(receiptTotal, live),
  };
}
