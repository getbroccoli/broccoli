import type { ExpenseFields, StoredExpense, StoredLine, StoredWaitingLine } from "../db";
import { RECEIPT_MARKS, type ReceiptMark, receiptVat } from "../domain";

/**
 * Drops marks for edited fields and keeps the receipt's VAT until prices change. A daily rate that
 * reaches a waiting receipt is not an edit: its lines end as if the rate had come with the scan.
 */
export function keepReceiptFields(
  expense: StoredExpense,
  fields: ExpenseFields,
  before: readonly (StoredLine | StoredWaitingLine)[],
): { fields: ExpenseFields; marks: ReceiptMark[] } {
  const marks = new Set(expense.filledFromReceipt);
  if (fields.merchant !== expense.merchant) marks.delete("merchant");
  if (fields.spendDate !== expense.spendDate) marks.delete("spend_date");
  if (fields.description !== expense.description) marks.delete("description");
  const rateCame =
    before.some(({ amountMinor }) => amountMinor === null) && fields.foreignSource === "ecb_daily";
  const priceChanged =
    before.length !== fields.lines.length ||
    before.some((line, index) => {
      const next = fields.lines[index]!;
      return (
        (!rateCame && line.amountMinor !== next.amountMinor) ||
        line.originalMinor !== next.originalMinor ||
        line.originalCurrency !== next.originalCurrency ||
        line.vatRate !== next.vatRate
      );
    });
  if (priceChanged) marks.delete("vat");
  const changedCurrency =
    rateCame || fields.totalMinor === null
      ? before.some((line) => line.originalCurrency !== fields.lines[0]?.originalCurrency)
      : foreignChanged(expense, fields);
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
  const vat = rateCame
    ? marks.has("vat") && receiptVat(fields.lines.map(amountOf), fields.lines[0]!.vatRate)
    : !priceChanged && before.map(({ vatMinor }) => vatMinor);
  const lines = vat
    ? fields.lines.map((line, index) => ({ ...line, vatMinor: vat[index]! }))
    : fields.lines;
  return { fields: { ...fields, lines }, marks: RECEIPT_MARKS.filter((mark) => marks.has(mark)) };
}

const amountOf = ({ amountMinor }: { amountMinor: bigint | null }) => amountMinor ?? 0n;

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

/** A no-rate fill leaves the currency mark while the foreign columns stay empty. A domestic save drops it. */
function domesticAfterForeignReceipt(expense: StoredExpense, fields: ExpenseFields): boolean {
  return (
    fields.foreignCurrency === null &&
    expense.filledFromReceipt.includes("currency") &&
    expense.receiptTotalCurrency !== null &&
    expense.receiptTotalCurrency !== expense.totalCurrency
  );
}
