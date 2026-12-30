import type { StoredExpense } from "../db";
import type { ExpensesDependencies } from "./dependencies";
import type { ExpenseInput } from "./expenseInput";

export type ScanOutcome = "queued" | "filled" | "ignored" | "failed";

/**
 * Ids, a count and flags only: a receipt reading never logs the values it read. `converted` is set
 * when the reading wrote lines, and false when they wait for an exchange rate.
 */
export function logScan(
  logger: ExpensesDependencies["logger"],
  expenseId: string,
  attachmentId: string,
  outcome: ScanOutcome,
  fieldCount: number,
  converted?: boolean,
): void {
  logger.info({ expenseId, attachmentId, outcome, fieldCount, converted }, "Scanned a receipt");
}

/** What a person saved on a receipt: `converted` is false while it waits for an exchange rate. */
export function logReceipt(
  logger: ExpensesDependencies["logger"],
  { id: expenseId, totalMinor }: StoredExpense,
  input: ExpenseInput,
  message: string,
): void {
  logger.info(
    {
      expenseId,
      lineCount: input.lines.length,
      kind: "receipt",
      foreign: input.foreign !== undefined,
      ...(input.foreign ? { source: input.foreign.source } : {}),
      converted: totalMinor !== null,
    },
    message,
  );
}
