import { ApplicationError, invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { expenseRepository, type ExpenseFields, type StoredExpense, type StoredLine } from "../db";
import { MANAGE_SETTINGS } from "./categoryService";
import type { ExpensesDependencies } from "./dependencies";
import {
  EXPENSE,
  EXPENSE_RECORD_TYPE,
  expenseRecordValue,
  lockReadableExpense,
  requireNotClaimed,
} from "./expenseRecordType";
import type { ExpenseView } from "./expenseView";
import {
  type MileageInput,
  type MileageQuoteRequest,
  mileageFields,
  mileageQuoteFor,
} from "./mileage";
import { applyCompanyRates, type MileageRateInput, readMileageRates } from "./mileageRates";

type AppendChanges = (
  tx: Tx,
  ctx: SecurityContext,
  expense: StoredExpense,
  fields: ExpenseFields,
  before: readonly StoredLine[],
) => Promise<void>;

/** Mileage reads and writes on the expense service. Receipts stay on that service. */
export function mileageOperations({
  orm,
  transact,
  logger,
  records,
  companyCurrency,
  readOne,
  appendChanges,
}: Pick<ExpensesDependencies, "orm" | "transact" | "logger" | "records" | "companyCurrency"> & {
  readOne: (id: string) => Promise<ExpenseView>;
  appendChanges: AppendChanges;
}) {
  return {
    async createMileage(ctx: SecurityContext, input: MileageInput): Promise<ExpenseView> {
      requireAgentWriteScope(ctx);
      const employeeId = requireEmployee(ctx);
      await records.requireCreate(ctx, EXPENSE, employeeId, expenseRecordValue("false"));
      const currency = await companyCurrency.read(ctx);
      const created = await transact(async (tx) => {
        const fields = await mileageFields(tx, employeeId, input, currency, null);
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
        { expenseId: created.id, lineCount: created.lineCount, kind: "mileage" },
        "Recorded an expense",
      );
      return readOne(created.id);
    },
    async updateMileage(
      caller: SecurityContext,
      { expenseId, ...input }: MileageInput & { expenseId: string },
    ): Promise<ExpenseView> {
      requireAgentWriteScope(caller);
      const saved = await transact(async (tx) => {
        const ctx = records.securityForWrite(caller, tx);
        const expense = await lockReadableExpense(ctx, tx, expenseId);
        requireNotClaimed(expense);
        if (expense.kind !== "mileage") throw invalidInput([{ field: "kind", code: "invalid" }]);
        await ctx.requireInScope(
          EXPENSE,
          "update",
          expense.employeeId,
          expenseRecordValue(expense.shared),
        );
        const fields = await mileageFields(
          tx,
          expense.employeeId,
          input,
          expense.totalCurrency,
          expense.id,
        );
        const repository = expenseRepository(tx);
        const before = await repository.linesOf([expense.id]);
        await repository.replace(expense.id, fields);
        if (expense.shared === "true") await appendChanges(tx, ctx, expense, fields, before);
        return { id: expense.id, lineCount: fields.lines.length };
      });
      logger.info(
        { expenseId: saved.id, lineCount: saved.lineCount, kind: "mileage" },
        "Changed an expense",
      );
      return readOne(saved.id);
    },
    async mileageQuote(ctx: SecurityContext, input: MileageQuoteRequest) {
      const employeeId = requireEmployee(ctx);
      const currency = await companyCurrency.read(ctx);
      const excludeId = input.expenseId ? parseUuid(input.expenseId) : null;
      if (input.expenseId && !excludeId) {
        throw invalidInput([{ field: "expenseId", code: "invalid" }]);
      }
      return mileageQuoteFor(orm, employeeId, input, currency, excludeId);
    },
    listMileageRates: () => readMileageRates(orm),
    async updateMileageRates(ctx: SecurityContext, input: readonly MileageRateInput[]) {
      ctx.require(MANAGE_SETTINGS);
      await transact((tx) => applyCompanyRates(tx, input));
      logger.info({ rateCount: input.length }, "Changed mileage rates");
    },
  };
}

function requireEmployee(ctx: SecurityContext): string {
  const employeeId = ctx.user?.employeeId;
  if (!employeeId) throw new ApplicationError("FORBIDDEN", "Only an employee records expenses.");
  return employeeId;
}
