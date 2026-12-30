import type { BeforeCommitHandler, Tx } from "@getbroccoli/sdk/db";
import type { ReceiptField, ReceiptReading, ReceiptReadResult } from "@getbroccoli/sdk/files";
import { parseCurrencyCode } from "@getbroccoli/sdk/money";
import { todayInLondon } from "@getbroccoli/sdk/dates";

import {
  categoryRepository,
  type ExpenseLineWrite,
  expenseRepository,
  type ReceiptColumnPatch,
  receiptScanRepository,
  receiptStore,
  settingsRepository,
  type StoredExpense,
  type StoredHighlight,
} from "../db";
import {
  fillFromReceipt,
  itemBoxesOf,
  receiptDate,
  type ReceiptFill,
  type ReceiptFillLine,
  type ReceiptRate,
} from "../domain";

import type { ExpensesDependencies } from "./dependencies";
import { isClaimable } from "./expenseRecordType";
import { logScan } from "./receiptLog";

type ApplyDeps = Pick<ExpensesDependencies, "logger" | "exchangeRates">;

type ReceiptEvent = { attachmentId: string } & ReceiptReadResult;

/** Applies `files.receipt_read` in the transaction that published it, so a throw retries the job. */
export function applyReceiptReads(dependencies: ApplyDeps): BeforeCommitHandler {
  return async (tx, events) => {
    for (const event of events) {
      if (event.type === "files.receipt_read")
        await applyReceiptRead(dependencies, tx, event.payload);
    }
  };
}

/** Writes a reading onto the pending expense for its attachment. A second delivery changes nothing. */
export async function applyReceiptRead(
  dependencies: ApplyDeps,
  tx: Tx,
  event: ReceiptEvent,
): Promise<void> {
  const scans = receiptScanRepository(tx);
  const found = await scans.findByAttachment(event.attachmentId);
  if (!found || found.status !== "pending") {
    if (found) logScan(dependencies.logger, found.expenseId, event.attachmentId, "ignored", 0);
    return;
  }
  const [expense] = await expenseRepository(tx).lockByIds([found.expenseId]);
  if (!expense) return;
  const scan = await scans.findByAttachment(event.attachmentId);
  if (!scan || scan.status !== "pending" || scan.expenseId !== expense.id) {
    logScan(dependencies.logger, expense.id, event.attachmentId, "ignored", 0);
    return;
  }
  if (!isClaimable(expense)) {
    await scans.setStatus(event.attachmentId, "failed");
    logScan(dependencies.logger, expense.id, event.attachmentId, "failed", 0);
    return;
  }
  const filled = await filledFrom(dependencies, tx, expense, event);
  if (filled.outcome === "failed") {
    await scans.setStatus(event.attachmentId, "failed");
    logScan(dependencies.logger, expense.id, event.attachmentId, "failed", 0);
    return;
  }
  if (filled.outcome === "filled") {
    await receiptStore(tx).writeFilled(expense.id, patchOf(filled), filled.lines.map(lineOf));
  }
  await scans.setRead(
    event.attachmentId,
    event.status === "read" ? highlightsOf(event.reading, filled.lines, expense.totalCurrency) : [],
  );
  logScan(dependencies.logger, expense.id, event.attachmentId, filled.outcome, filled.fieldCount);
}

async function filledFrom(
  dependencies: ApplyDeps,
  tx: Tx,
  expense: StoredExpense,
  event: ReceiptEvent,
): Promise<ReceiptFill> {
  const lines = await expenseRepository(tx).linesOf([expense.id]);
  const categories = (await categoryRepository(tx).list()).filter((category) => category.active);
  const { vatRegistered } = await settingsRepository(tx).read();
  const rate = await rateForReading(dependencies, tx, event, expense);
  return fillFromReceipt({
    result: resultOf(event),
    today: todayInLondon(),
    companyCurrency: expense.totalCurrency,
    vatRegistered,
    categories: categories.map(({ id, name }) => ({ id, name })),
    stored: {
      merchant: expense.merchant,
      description: expense.description,
      spendDate: expense.spendDate,
      totalMinor: expense.totalMinor,
      lineCount: lines.length,
    },
    rate,
  });
}

async function rateForReading(
  { exchangeRates }: ApplyDeps,
  tx: Tx,
  event: ReceiptEvent,
  expense: StoredExpense,
): Promise<ReceiptRate | null> {
  if (event.status !== "read") return null;
  const code = currencyCode(event.reading.currency);
  const on = receiptDate(event.reading.date, todayInLondon()) ?? expense.spendDate;
  if (!code || code === expense.totalCurrency || !on) return null;
  return exchangeRates.rateFor(tx, { from: code, to: expense.totalCurrency, on });
}

function patchOf(filled: ReceiptFill): ReceiptColumnPatch {
  return {
    filledFromReceipt: filled.marks,
    ...(filled.description !== null ? { description: filled.description } : {}),
    ...(filled.merchant !== null ? { merchant: filled.merchant } : {}),
    ...(filled.spendDate !== null ? { spendDate: filled.spendDate } : {}),
    ...(filled.totalMinor !== null ? { totalMinor: filled.totalMinor } : {}),
    ...(filled.receiptTotal
      ? {
          receiptTotalMinor: filled.receiptTotal.minor,
          receiptTotalCurrency: filled.receiptTotal.currency,
        }
      : {}),
    ...(filled.foreign
      ? {
          foreignCurrency: filled.foreign.currency,
          foreignTotalMinor: filled.foreign.totalMinor,
          foreignRate: filled.foreign.rate,
          foreignSource: filled.foreign.source,
          foreignRateDate: filled.foreign.rateDate,
          foreignFlag: null,
        }
      : {}),
  };
}

function highlightsOf(
  { highlights = [], itemHighlights = [] }: ReceiptReading,
  lines: readonly ReceiptFillLine[],
  companyCurrency: string,
): StoredHighlight[] {
  return [...highlights, ...itemBoxesOf(itemHighlights, lines, companyCurrency)];
}

function lineOf(line: ReceiptFillLine, index: number): ExpenseLineWrite {
  return {
    ...line,
    position: index + 1,
    miles: null,
    ratePence: null,
    taxableMinor: 0n,
  };
}

function resultOf(event: ReceiptEvent): ReceiptReadResult {
  return event.status === "failed"
    ? { status: "failed", reason: event.reason }
    : { status: "read", reading: event.reading };
}

function currencyCode(field: ReceiptField): string | null {
  if ("unread" in field || field.confidence < 0.8) return null;
  return parseCurrencyCode(field.value.trim());
}
