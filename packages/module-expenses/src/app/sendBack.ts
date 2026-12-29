import { ApplicationError } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { Tx } from "@getbroccoli/sdk/db";

import { claimRepository, expenseRepository, type StoredClaim, type StoredExpense } from "../db";
import { decidedClaimStatus, MAX_SENT_BACK, parseReason, paysTotal } from "../domain";
import { CLAIM_RECORD_TYPE } from "./claimRecordType";
import type { ExpensesDependencies } from "./dependencies";
import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";
import { expenseViews, type ExpenseView } from "./expenseView";
import { lockedToPay, logRefusal, parsedIds } from "./payoutShared";

type Deps = ExpensesDependencies;

/** Rejects approved expenses of to-pay claims and emails each employee once. */
export async function sendBack(
  deps: Deps,
  caller: SecurityContext,
  input: { expenseIds: readonly string[]; reason: string },
): Promise<ExpenseView[]> {
  const ids = parsedIds(input.expenseIds, MAX_SENT_BACK, "expenseIds", "There is no such expense.");
  const reason = parseReason(input.reason);
  try {
    const sent = await deps.transact((tx) => sendExpensesBack(deps, caller, tx, ids, reason));
    deps.logger.info({ expenseIds: ids, count: ids.length }, "Sent expenses back");
    return sent;
  } catch (error) {
    logRefusal(deps.logger, error, "Refused to send expenses back");
    throw error;
  }
}

async function sendExpensesBack(
  deps: Deps,
  caller: SecurityContext,
  tx: Tx,
  ids: readonly string[],
  reason: string,
): Promise<ExpenseView[]> {
  const ctx = deps.records.securityForWrite(caller, tx);
  const expenses = await lockedExpenses(tx, ids);
  if (expenses.some((expense) => expense.status !== "approved" || !expense.claimId)) {
    throw new ApplicationError("CONFLICT", "An expense is not in a claim waiting to be paid.");
  }
  const claims = await lockedToPay(ctx, tx, [
    ...new Set(expenses.map((expense) => expense.claimId!)),
  ]);
  await rejectExpenses(tx, expenses, reason, caller.user?.employeeId ?? null);
  await closeOrRetotal(deps, tx, ctx, claims);
  await appendSentBack(deps, tx, ctx, expenses, reason);
  await queueSentBack(deps, tx, caller, expenses);
  return expenseViews(tx, await expenseRepository(tx).findByIds(ids));
}

async function lockedExpenses(tx: Tx, ids: readonly string[]): Promise<StoredExpense[]> {
  const expenses = await expenseRepository(tx).lockByIds(ids);
  if (expenses.length !== ids.length) {
    throw new ApplicationError("NOT_FOUND", "There is no such expense.");
  }
  return expenses;
}

async function rejectExpenses(
  tx: Tx,
  expenses: readonly StoredExpense[],
  reason: string,
  byEmployeeId: string | null,
): Promise<void> {
  for (const [claimId, group] of Map.groupBy(expenses, (expense) => expense.claimId!)) {
    await expenseRepository(tx).decide(
      claimId,
      group.map((expense) => ({ id: expense.id, status: "rejected", comment: reason })),
      byEmployeeId,
    );
  }
}

async function closeOrRetotal(
  deps: Deps,
  tx: Tx,
  ctx: SecurityContext,
  claims: readonly StoredClaim[],
): Promise<void> {
  for (const claim of claims) {
    const totalMinor = paysTotal(await expenseRepository(tx).approvedLines(claim.id));
    const status = decidedClaimStatus(totalMinor);
    await claimRepository(tx).decide(claim.id, status, totalMinor);
    await deps.records.trusted(tx).appendHistory(ctx, {
      recordType: CLAIM_RECORD_TYPE,
      operation: "UPDATED",
      cause: { kind: "expenses.sent_back", ref: claim.id },
      records: [
        {
          recordId: claim.id,
          changes: [
            { field: "status", oldValue: claim.status, newValue: status },
            { field: "total", oldValue: String(claim.totalMinor), newValue: String(totalMinor) },
          ],
        },
      ],
    });
  }
}

async function appendSentBack(
  deps: Deps,
  tx: Tx,
  ctx: SecurityContext,
  expenses: readonly StoredExpense[],
  reason: string,
): Promise<void> {
  await deps.records.trusted(tx).appendHistory(ctx, {
    recordType: EXPENSE_RECORD_TYPE,
    operation: "UPDATED",
    cause: { kind: "expenses.sent_back", ref: expenses[0]!.id },
    reason,
    records: expenses.map((expense) => ({
      recordId: expense.id,
      changes: [
        { field: "status", oldValue: "approved", newValue: "rejected" },
        { field: "claimId", oldValue: expense.claimId, newValue: null },
        { field: "decisionComment", oldValue: null, newValue: reason },
      ],
    })),
  });
}

async function queueSentBack(
  deps: Deps,
  tx: Tx,
  caller: SecurityContext,
  expenses: readonly StoredExpense[],
): Promise<void> {
  const batchId = crypto.randomUUID();
  const byEmployee = Map.groupBy(expenses, (expense) => expense.employeeId);
  for (const [employeeId, employeeExpenses] of byEmployee) {
    await deps.notifications.trusted(tx).notify({
      recipientEmployeeId: employeeId,
      byEmployeeId: caller.user?.employeeId ?? null,
      emailTemplateKey: "expenses.expense_sent_back",
      record: { recordType: EXPENSE_RECORD_TYPE, recordId: employeeExpenses[0]!.id },
      key: `sent_back:${batchId}:${employeeId}`,
    });
  }
}
