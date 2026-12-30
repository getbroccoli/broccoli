import type { ExpensePartsFragment, ExpenseReceiptHighlightField } from "../__generated__/graphql";

import type { ExpenseValues } from "./expenseValues";

/** A box on the receipt: its field, or `ITEM:2` for the line saved second. */
export type ReceiptBoxName = Exclude<ExpenseReceiptHighlightField, "ITEM"> | `ITEM:${number}`;

export function boxNameOf({
  field,
  line,
}: Pick<ExpensePartsFragment["receiptHighlights"][number], "field" | "line">): ReceiptBoxName {
  return field === "ITEM" ? `ITEM:${line ?? 0}` : field;
}

/** The box of each line now in the form. Null when the saved expense has no such description and amount. */
export function lineBoxNames(
  saved: ExpenseValues,
  { lines, foreign }: ExpenseValues,
): (ReceiptBoxName | null)[] {
  if (foreign?.currency !== saved.foreign?.currency) return lines.map(() => null);
  const taken = new Set<number>();
  return lines.map(({ description, amount }): ReceiptBoxName | null => {
    const at = saved.lines.findIndex(
      (line, index) =>
        !taken.has(index) && line.description === description && line.amount === amount,
    );
    if (at < 0) return null;
    taken.add(at);
    return `ITEM:${at + 1}`;
  });
}

/** The box to make stand out. A line without its own is found in the total. */
export function strongBox(
  focused: ReceiptBoxName | null,
  drawn: readonly ReceiptBoxName[],
): ReceiptBoxName | null {
  return focused?.startsWith("ITEM:") && !drawn.includes(focused) ? "TOTAL" : focused;
}
