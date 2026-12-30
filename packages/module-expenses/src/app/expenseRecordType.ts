import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import { type Orm, sql, type Tx } from "@getbroccoli/sdk/db";
import { moneyText } from "@getbroccoli/sdk/money";
import {
  type RecordProperty,
  type RecordTypeRegistration,
  readableConditionOf,
  recordValueOf,
} from "@getbroccoli/sdk/records";
import {
  requireEmployee,
  isInRecordScope,
  requireAgentWriteScope,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import { expenseRepository, expenses, type StoredExpense } from "../db";
import type { ExpensesDependencies } from "./dependencies";
import { expenseNames } from "./expenseNames";

/** Expenses' permission object; an expense's subject is its employee. */
export const EXPENSE = "expenses.expense";

/** The record type expenses are registered under, for history and receipts. */
export const EXPENSE_RECORD_TYPE = "expenses.Expense";

/** Whether an expense was ever claimed: an unshared one is its employee's alone. */
export const SHARED_VALUES = [
  { value: "false", label: "Unshared", sensitive: true },
  { value: "true", label: "Shared", sensitive: false },
] as const;

/** The expense's `shared` value, for permission checks. */
export function expenseRecordValue(shared: StoredExpense["shared"]) {
  return recordValueOf({ name: "shared" }, SHARED_VALUES, shared);
}

/** The shared property of expenses, reading each one's current value. */
export function expenseProperty(orm: Orm): RecordProperty {
  return {
    name: "shared",
    values: SHARED_VALUES,
    readRecords: async (ids, tx) => {
      const repository = expenseRepository(tx ?? orm);
      const rows = await (tx ? repository.lockByIds(ids) : repository.findByIds(ids));
      const names = await expenseNames(tx ?? orm, rows);
      return new Map(
        rows.map((row) => [
          row.id,
          {
            subject: row.employeeId,
            value: row.shared,
            record: withTitle(row, names.get(row.id)!),
          },
        ]),
      );
    },
    expression: sql`${expenses.shared}`,
  };
}

/** The condition that lets through only the expenses the caller may read. */
export function readableExpenses(ctx: SecurityContext, property: RecordProperty) {
  return readableConditionOf(ctx, {
    scope: { object: EXPENSE, subject: expenses.employeeId },
    property,
  });
}

/** The locked expense when the caller may read it; a hidden one is refused as missing. */
export async function lockReadableExpense(
  ctx: SecurityContext,
  tx: Tx,
  expenseId: string,
): Promise<StoredExpense> {
  const id = parseUuid(expenseId);
  const [expense] = id ? await expenseRepository(tx).lockByIds([id]) : [];
  if (!expense || !(await mayDo(ctx, "read", expense))) {
    throw new ApplicationError("NOT_FOUND", "There is no such expense.");
  }
  return expense;
}

/** Whether the caller's grants reach this expense for the action. */
export async function mayDo(
  ctx: SecurityContext,
  action: "read" | "update",
  expense: StoredExpense,
): Promise<boolean> {
  const scope = await ctx.recordValueScope(EXPENSE, action, expenseRecordValue(expense.shared));
  return isInRecordScope(scope, expense.employeeId);
}

/** Whether an expense is out of any claim: never claimed, withdrawn or rejected. */
export function isClaimable({ status }: StoredExpense): boolean {
  return status === "not_claimed" || status === "rejected";
}

/**
 * Whether a foreign receipt may be kept without an exchange rate: while it has no total yet and no
 * claim has shown it to anyone else.
 */
export function mayWaitForRate({ kind, totalMinor, shared }: StoredExpense): boolean {
  return kind === "receipt" && totalMinor === null && shared === "false";
}

/** Refuses to change an expense in a claim. */
export function requireNotClaimed(expense: StoredExpense): void {
  if (!isClaimable(expense)) {
    throw new ApplicationError("CONFLICT", "This expense is in a claim, so it can’t change.");
  }
}

/** An expense as its record reads, titled "Taxi · £28.20", as a claim's approval lists it. */
function withTitle(row: StoredExpense, name: string) {
  const amount =
    row.totalMinor === null
      ? ""
      : // Non-breaking spaces keep the amount with the name's last word when a title wraps.
        `\u00a0·\u00a0${moneyText({ minor: row.totalMinor, currency: row.totalCurrency })}`;
  return { ...row, title: `${name}${amount}` };
}

/** Expenses as records: their history, receipts and who may read them. */
export function expenseRecordType(orm: Orm): RecordTypeRegistration {
  const repository = expenseRepository(orm);
  return {
    graphqlType: "Expense",
    canonicalId: parseUuid,
    loadRecords: async (ids) => {
      const rows = await repository.findByIds(ids);
      const names = await expenseNames(orm, rows);
      return new Map(rows.map((row) => [row.id, withTitle(row, names.get(row.id)!)]));
    },
    subjectsOf: async (ids, tx) =>
      new Map(
        (await expenseRepository(tx ?? orm).findByIds(ids)).map(({ id, employeeId }) => [
          id,
          employeeId,
        ]),
      ),
    // Saved only through the expense's own update mutation, which refuses a claimed expense.
    permissions: {
      object: EXPENSE,
      editableFields: ["spendDate", "merchant", "description", "people", "lines"],
      updateFieldsByAction: true,
    },
    references: { decidedByEmployeeId: "employee" },
    property: expenseProperty(orm),
    attachments: true,
    keepAttachments: (record) =>
      isClaimable(record as StoredExpense)
        ? null
        : "Files can’t be deleted while the expense is in a claim. You can still add files.",
  };
}

/** Why a caller who isn't an employee can't record an expense. */
export const ONLY_EMPLOYEES_RECORD = "Only an employee records expenses.";

/** Why a caller who isn't an employee can't claim expenses. */
export const ONLY_EMPLOYEES_CLAIM = "Only an employee claims expenses.";

/** The employee whose new expense this is; it starts unshared, so nobody records it for them. */
export async function requireNewExpense(
  records: ExpensesDependencies["records"],
  ctx: SecurityContext,
): Promise<string> {
  requireAgentWriteScope(ctx);
  const employeeId = requireEmployee(ctx, ONLY_EMPLOYEES_RECORD);
  await records.requireCreate(ctx, EXPENSE, employeeId, expenseRecordValue("false"));
  return employeeId;
}

/** Whether `requireNewExpense` lets the caller record one, for a screen that offers it. */
export async function canRecordExpense(
  records: ExpensesDependencies["records"],
  ctx: SecurityContext,
): Promise<boolean> {
  const employeeId = ctx.user?.employeeId;
  if (!employeeId) return false;
  const unshared = expenseRecordValue("false");
  const modes = await records.writeModes(ctx, EXPENSE, "create", [employeeId], unshared);
  return modes.get(employeeId) !== "refused";
}
