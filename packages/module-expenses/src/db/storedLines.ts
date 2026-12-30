import type { expenseLines } from "./expenseLinesTable";

export type LineRow = typeof expenseLines.$inferSelect;
/** A line with its amount in the expense's currency. */
export type StoredLine = LineRow & { amountMinor: bigint };
/** A line of a foreign receipt that has no exchange rate yet: an original amount and nothing else. */
export type StoredWaitingLine = LineRow & {
  amountMinor: null;
  originalMinor: bigint;
  originalCurrency: string;
};

/** Whether a line has its amount in the expense's currency, and so counts as money. */
export const isPriced = <Line extends Pick<LineRow, "amountMinor">>(
  line: Line,
): line is Line & { amountMinor: bigint } => line.amountMinor !== null;

/** `expense_lines_amount_or_original` gives every line without an amount its original. */
export const isWaiting = (line: LineRow): line is StoredWaitingLine => line.amountMinor === null;
