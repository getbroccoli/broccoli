import { ApplicationError, invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  expenseRepository,
  type ExpenseFields,
  type ExpenseKind,
  type StoredExpense,
  type StoredLine,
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

export type AppendChanges = (
  tx: Tx,
  ctx: SecurityContext,
  expense: StoredExpense,
  fields: ExpenseFields,
  before: readonly StoredLine[],
) => Promise<void>;

/** Prices an expense in a transaction for this employee, in this currency. */
type Price = (
  tx: Tx,
  employeeId: string,
  currency: string,
  excludeId: string | null,
) => Promise<ExpenseFields>;

export type PricedWriteDependencies = Pick<
  ExpensesDependencies,
  "transact" | "logger" | "records" | "companyCurrency"
> & {
  readOne: (id: string) => Promise<ExpenseView>;
  appendChanges: AppendChanges;
};

/** Creates and replaces expenses the module prices itself, such as mileage and per diem. */
export function pricedExpenseWrites({
  transact,
  logger,
  records,
  companyCurrency,
  readOne,
  appendChanges,
}: PricedWriteDependencies) {
  return {
    async create(ctx: SecurityContext, kind: ExpenseKind, price: Price): Promise<ExpenseView> {
      requireAgentWriteScope(ctx);
      const employeeId = requireEmployee(ctx);
      await records.requireCreate(ctx, EXPENSE, employeeId, expenseRecordValue("false"));
      const currency = await companyCurrency.read(ctx);
      const created = await transact(async (tx) => {
        const fields = await price(tx, employeeId, currency, null);
        const expense = await expenseRepository(tx).insert(employeeId, fields);
        await records.trusted(tx).appendHistory(ctx, {
          recordType: EXPENSE_RECORD_TYPE,
          operation: "CREATED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: [{ recordId: expense.id, changes: [] }],
        });
        return { id: expense.id, lineCount: fields.lines.length };
      });
      logger.info(
        { expenseId: created.id, lineCount: created.lineCount, kind },
        "Recorded an expense",
      );
      return readOne(created.id);
    },
    async replace(
      caller: SecurityContext,
      expenseId: string,
      kind: ExpenseKind,
      price: Price,
    ): Promise<ExpenseView> {
      requireAgentWriteScope(caller);
      const saved = await transact(async (tx) => {
        const ctx = records.securityForWrite(caller, tx);
        const expense = await lockReadableExpense(ctx, tx, expenseId);
        requireNotClaimed(expense);
        if (expense.kind !== kind) throw invalidInput([{ field: "kind", code: "invalid" }]);
        await ctx.requireInScope(
          EXPENSE,
          "update",
          expense.employeeId,
          expenseRecordValue(expense.shared),
        );
        const fields = await price(tx, expense.employeeId, expense.totalCurrency, expense.id);
        const repository = expenseRepository(tx);
        const before = await repository.linesOf([expense.id]);
        await repository.replace(expense.id, fields);
        if (expense.shared === "true") await appendChanges(tx, ctx, expense, fields, before);
        return { id: expense.id, lineCount: fields.lines.length };
      });
      logger.info({ expenseId: saved.id, lineCount: saved.lineCount, kind }, "Changed an expense");
      return readOne(saved.id);
    },
  };
}

export function requireEmployee(ctx: SecurityContext): string {
  const employeeId = ctx.user?.employeeId;
  if (!employeeId) throw new ApplicationError("FORBIDDEN", "Only an employee records expenses.");
  return employeeId;
}

/** The caller's own saved expense a quote is about. Null for one not saved yet. */
export async function savedExpense(
  orm: Orm,
  employeeId: string,
  expenseId: string | null | undefined,
): Promise<StoredExpense | null> {
  if (!expenseId) return null;
  const id = parseUuid(expenseId);
  if (!id) throw invalidInput([{ field: "expenseId", code: "invalid" }]);
  const [expense] = await expenseRepository(orm).findByIds([id]);
  return expense?.employeeId === employeeId ? expense : null;
}
