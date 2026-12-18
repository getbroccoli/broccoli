import type { ExpensesDependencies } from "./dependencies";

export type ScanOutcome = "queued" | "filled" | "ignored" | "failed";

/** Ids and a count only: a receipt reading never logs the values it read. */
export function logScan(
  logger: ExpensesDependencies["logger"],
  expenseId: string,
  attachmentId: string,
  outcome: ScanOutcome,
  fieldCount: number,
): void {
  logger.info({ expenseId, attachmentId, outcome, fieldCount }, "Scanned a receipt");
}
