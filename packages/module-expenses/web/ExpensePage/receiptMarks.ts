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
