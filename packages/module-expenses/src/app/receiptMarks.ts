import type { ExpenseFields, ExpenseLineWrite, StoredExpense, StoredLine } from "../db";
import { RECEIPT_MARKS, type ReceiptMark } from "../domain";

/** The marks an edit keeps: a changed field loses its mark, an unchanged one keeps it. */
export function keptMarks(
  expense: StoredExpense,
  fields: ExpenseFields,
  before: readonly StoredLine[],
): ReceiptMark[] {
  const marks = new Set(expense.filledFromReceipt);
  if (fields.merchant !== expense.merchant) marks.delete("merchant");
  if (fields.spendDate !== expense.spendDate) marks.delete("spend_date");
  if (linesChanged(before, fields.lines)) {
    marks.delete("total");
    marks.delete("vat");
    marks.delete("category");
  }
  if (foreignChanged(expense, fields)) marks.delete("currency");
  return RECEIPT_MARKS.filter((mark) => marks.has(mark));
}

function linesChanged(before: readonly StoredLine[], after: readonly ExpenseLineWrite[]): boolean {
  if (before.length !== after.length) return true;
  return before.some((line, index) => {
    const next = after[index]!;
    return (
      line.categoryId !== next.categoryId ||
      line.amountMinor !== next.amountMinor ||
      line.vatRate !== next.vatRate ||
      line.vatMinor !== next.vatMinor
    );
  });
}

function foreignChanged(expense: StoredExpense, fields: ExpenseFields): boolean {
  return (
    expense.foreignCurrency !== fields.foreignCurrency ||
    expense.foreignRate !== fields.foreignRate ||
    expense.foreignSource !== fields.foreignSource
  );
}
