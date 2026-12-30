import type { ExpenseFields, StoredExpense, StoredLine, StoredWaitingLine } from "../db";
import { RECEIPT_MARKS, type ReceiptMark } from "../domain";

/** Drop marks for edited fields and keep the saved VAT until prices change. */
export function keepReceiptFields(
  expense: StoredExpense,
  fields: ExpenseFields,
  before: readonly (StoredLine | StoredWaitingLine)[],
): { fields: ExpenseFields; marks: ReceiptMark[] } {
  const marks = new Set(expense.filledFromReceipt);
  if (fields.merchant !== expense.merchant) marks.delete("merchant");
  if (fields.spendDate !== expense.spendDate) marks.delete("spend_date");
  if (fields.description !== expense.description) marks.delete("description");
  const priceChanged =
    before.length !== fields.lines.length ||
    before.some((line, index) => {
      const next = fields.lines[index]!;
      return (
        line.amountMinor !== next.amountMinor ||
        line.originalMinor !== next.originalMinor ||
        line.originalCurrency !== next.originalCurrency ||
        line.vatRate !== next.vatRate
      );
    });
  if (priceChanged) marks.delete("vat");
  const changedCurrency = foreignChanged(expense, fields);
  if (
    changedCurrency ||
    priceChanged ||
    before.some(
      (line, index) =>
        line.categoryId !== fields.lines[index]!.categoryId ||
        line.description !== fields.lines[index]!.description,
    )
  ) {
    marks.delete("total");
    marks.delete("category");
  }
  if (changedCurrency) marks.delete("currency");
  // Saving just a label or category must not round the receipt's VAT again per line.
  const lines = !priceChanged
    ? fields.lines.map((line, index) => ({ ...line, vatMinor: before[index]!.vatMinor }))
    : fields.lines;
  return { fields: { ...fields, lines }, marks: RECEIPT_MARKS.filter((mark) => marks.has(mark)) };
}

function foreignChanged(expense: StoredExpense, fields: ExpenseFields): boolean {
  if (
    expense.foreignCurrency !== fields.foreignCurrency ||
    expense.foreignRate !== fields.foreignRate ||
    expense.foreignSource !== fields.foreignSource
  ) {
    return true;
  }
  return domesticAfterForeignReceipt(expense, fields);
}

/**
 * A no-rate fill leaves the currency mark while the foreign columns stay empty. A domestic save
 * drops it; a save that still waits for a rate has no total yet and keeps it.
 */
function domesticAfterForeignReceipt(expense: StoredExpense, fields: ExpenseFields): boolean {
  return (
    fields.foreignCurrency === null &&
    fields.totalMinor !== null &&
    expense.filledFromReceipt.includes("currency") &&
    expense.receiptTotalCurrency !== null &&
    expense.receiptTotalCurrency !== expense.totalCurrency
  );
}
