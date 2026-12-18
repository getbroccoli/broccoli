import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  categoryRepository,
  expenseRepository,
  receiptScanRepository,
  receiptStore,
  type StoredExpense,
} from "../db";

import type { ExpensesDependencies } from "./dependencies";
import {
  EXPENSE,
  EXPENSE_RECORD_TYPE,
  expenseRecordValue,
  lockReadableExpense,
  requireNotClaimed,
} from "./expenseRecordType";
import type { ExpenseView } from "./expenseView";
import { logScan } from "./receiptLog";

const NO_FOREIGN = {
  foreignCurrency: null,
  foreignTotalMinor: null,
  foreignRate: null,
  foreignSource: null,
  foreignRateDate: null,
  foreignFlag: null,
} as const;

type SyncDeps = Pick<
  ExpensesDependencies,
  "transact" | "logger" | "records" | "companyCurrency" | "files"
>;

export interface SyncReceiptInput {
  expenseId: string;
  attachmentId: string;
  removed: boolean;
}

/** An empty unshared receipt a scan can fill. Merchant, date and total stay empty. */
export async function prepareReceipt(deps: SyncDeps, ctx: SecurityContext): Promise<StoredExpense> {
  const employeeId = ctx.user?.employeeId;
  if (!employeeId) throw new ApplicationError("FORBIDDEN", "Only an employee records expenses.");
  await deps.records.requireCreate(ctx, EXPENSE, employeeId, expenseRecordValue("false"));
  const currency = await deps.companyCurrency.read(ctx);
  return deps.transact(async (tx) => {
    const expense = await receiptStore(tx).insertDraft(employeeId, currency);
    await deps.records.trusted(tx).appendHistory(ctx, {
      recordType: EXPENSE_RECORD_TYPE,
      operation: "CREATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [{ recordId: expense.id, changes: [] }],
    });
    return expense;
  });
}

/** Queues a reading for a new file, or clears what that file filled when it is removed. */
export async function syncReceipt(
  deps: SyncDeps,
  caller: SecurityContext,
  input: SyncReceiptInput,
  readOne: (id: string) => Promise<ExpenseView>,
): Promise<ExpenseView> {
  const queued = await deps.transact(async (tx) => {
    const ctx = deps.records.securityForWrite(caller, tx);
    const expense = await lockReadableExpense(ctx, tx, input.expenseId);
    requireNotClaimed(expense);
    if (input.removed) {
      await removeScan(tx, expense, input.attachmentId);
      return false;
    }
    if (!(await attachmentOnExpense(deps, ctx, expense.id, input.attachmentId))) {
      throw new ApplicationError("NOT_FOUND", "There is no such attachment.");
    }
    return queueScan(deps, tx, ctx, expense, input.attachmentId);
  });
  if (queued) logScan(deps.logger, input.expenseId, input.attachmentId, "queued", 0);
  return readOne(input.expenseId);
}

async function removeScan(tx: Tx, expense: StoredExpense, attachmentId: string): Promise<void> {
  const scans = receiptScanRepository(tx);
  const scan = await scans.findByExpense(expense.id);
  if (scan?.attachmentId !== attachmentId) return;
  const lines = await expenseRepository(tx).linesOf([expense.id]);
  const marks = new Set(expense.filledFromReceipt);
  const deleteLine = marks.has("total") && lines.length === 1;
  await receiptStore(tx).clearFilled(
    expense.id,
    {
      filledFromReceipt: [],
      receiptTotalMinor: null,
      receiptTotalCurrency: null,
      ...(marks.has("merchant") ? { merchant: null } : {}),
      ...(marks.has("spend_date") ? { spendDate: null } : {}),
      ...(deleteLine ? { totalMinor: null, ...NO_FOREIGN } : {}),
    },
    deleteLine,
  );
  await scans.delete(expense.id);
}

async function queueScan(
  deps: SyncDeps,
  tx: Tx,
  ctx: SecurityContext,
  expense: StoredExpense,
  attachmentId: string,
): Promise<boolean> {
  if (!(await canQueue(deps, tx, ctx, expense))) return false;
  const names = (await categoryRepository(tx).list())
    .filter((category) => category.active)
    .map(({ name }) => name)
    .slice(0, 100);
  const queued = await deps.files.readReceipt(tx, { attachmentId, categoryNames: names });
  if (queued) await receiptScanRepository(tx).insertPending(expense.id, attachmentId);
  return queued;
}

async function canQueue(
  deps: SyncDeps,
  tx: Tx,
  ctx: SecurityContext,
  expense: StoredExpense,
): Promise<boolean> {
  if (expense.kind !== "receipt") return false;
  if (expense.merchant !== null || expense.spendDate !== null || expense.totalMinor !== null) {
    return false;
  }
  const lines = await expenseRepository(tx).linesOf([expense.id]);
  if (lines.length > 0) return false;
  const scan = await receiptScanRepository(tx).findByExpense(expense.id);
  if (scan?.status === "pending") return false;
  return deps.files.receiptReadingAvailable(ctx);
}

async function attachmentOnExpense(
  deps: SyncDeps,
  ctx: SecurityContext,
  expenseId: string,
  attachmentId: string,
): Promise<boolean> {
  const listed = await deps.records.listAttachments(ctx, EXPENSE_RECORD_TYPE, [expenseId]);
  return (listed.get(expenseId) ?? []).some((attachment) => attachment.id === attachmentId);
}
