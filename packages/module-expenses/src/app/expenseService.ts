import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import {
  type Connection,
  type ListArgs,
  type Orm,
  type PageArgs,
  paginate,
  type Tx,
} from "@getbroccoli/sdk/db";
import type { HistoryLine } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  categoryRepository,
  EXPENSE_SORT_VALUES,
  expenseRepository,
  type ExpenseFields,
  type ExpenseStatus,
  type StoredExpense,
  type StoredLine,
} from "../db";
import { expenseLinesChange } from "../domain";
import type { ExpensesDependencies } from "./dependencies";
import { type ExpenseInput, expenseFields } from "./expenseInput";
import {
  EXPENSE,
  EXPENSE_RECORD_TYPE,
  expenseProperty,
  expenseRecordValue,
  lockReadableExpense,
  readableExpenses,
  requireNotClaimed,
} from "./expenseRecordType";
import { type ExpenseView, expenseView } from "./expenseView";

/** An employee's own expenses: recorded, changed and deleted until claimed. */
export interface ExpenseService {
  /** Records an unshared, not-claimed expense of the caller in the company currency. */
  createExpense(ctx: SecurityContext, input: ExpenseInput): Promise<ExpenseView>;
  /** Replaces a not-claimed expense's fields and lines; CONFLICT once it waits in a claim. */
  changeExpense(
    ctx: SecurityContext,
    input: ExpenseInput & { expenseId: string },
  ): Promise<ExpenseView>;
  /** Deletes a not-claimed expense with its receipts; CONFLICT once it waits in a claim. */
  deleteExpense(ctx: SecurityContext, expenseId: string): Promise<void>;
  /** The expenses among these ids the caller may read, by id. */
  readExpenses(ctx: SecurityContext, ids: readonly string[]): Promise<Map<string, ExpenseView>>;
  /** The expenses the caller may read in each of these claims, earliest spend first, by claim id. */
  readClaimExpenses(
    ctx: SecurityContext,
    claimIds: readonly string[],
  ): Promise<Map<string, ExpenseView[]>>;
  /** The caller's own expenses, newest spend first, of these statuses when given. */
  listOwnExpenses(
    ctx: SecurityContext,
    args: ListArgs<"SPEND_DATE"> & { statuses?: readonly ExpenseStatus[] | null },
  ): Promise<Connection<ExpenseView>>;
  /** An expense's history, newest first, for who may read the expense. */
  readHistory(
    ctx: SecurityContext,
    expenseId: string,
    args: PageArgs,
  ): Promise<Connection<HistoryLine>>;
  /** The company currency every expense is in, for screens that add up amounts as typed. */
  readCurrency(ctx: SecurityContext): Promise<string>;
}

export function createExpenseService({
  orm,
  transact,
  logger,
  records,
  companyCurrency,
}: ExpensesDependencies): ExpenseService {
  const property = expenseProperty(orm);
  const withLines = (rows: readonly StoredExpense[]) => viewsWithLines(orm, rows);
  const readOne = async (id: string) =>
    (await withLines(await expenseRepository(orm).findByIds([id])))[0]!;
  return {
    readCurrency: (ctx) => companyCurrency.read(ctx),
    readHistory: (ctx, expenseId, args) =>
      records.readHistory(ctx, EXPENSE_RECORD_TYPE, expenseId, args),
    async createExpense(ctx, input) {
      const employeeId = ctx.user?.employeeId;
      if (!employeeId)
        throw new ApplicationError("FORBIDDEN", "Only an employee records expenses.");
      await records.requireCreate(ctx, EXPENSE, employeeId, expenseRecordValue("false"));
      const currency = await companyCurrency.read(ctx);
      const created = await transact(async (tx) => {
        const fields = await expenseFields(tx, input, currency);
        const expense = await expenseRepository(tx).insert(employeeId, fields);
        await records.trusted(tx).appendHistory(ctx, {
          recordType: EXPENSE_RECORD_TYPE,
          operation: "CREATED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: [{ recordId: expense.id, changes: [] }],
        });
        return expense;
      });
      logger.info({ expenseId: created.id, lineCount: input.lines.length }, "Recorded an expense");
      return readOne(created.id);
    },
    async changeExpense(caller, { expenseId, ...input }) {
      const id = await transact(async (tx) => {
        const ctx = records.securityForWrite(caller, tx);
        const expense = await lockReadableExpense(ctx, tx, expenseId);
        requireNotClaimed(expense);
        await ctx.requireInScope(
          EXPENSE,
          "update",
          expense.employeeId,
          expenseRecordValue(expense.shared),
        );
        const fields = await expenseFields(tx, input, expense.totalCurrency);
        const repository = expenseRepository(tx);
        const before = await repository.linesOf([expense.id]);
        await repository.replace(expense.id, fields);
        // An unshared expense is its employee's draft: only its creation and deletion are history.
        if (expense.shared === "true") {
          await appendChanges(tx, ctx, expense, fields, before);
        }
        return expense.id;
      });
      logger.info({ expenseId: id, lineCount: input.lines.length }, "Changed an expense");
      return readOne(id);
    },
    async deleteExpense(caller, expenseId) {
      const id = await transact(async (tx) => {
        const ctx = records.securityForWrite(caller, tx);
        const expense = await lockReadableExpense(ctx, tx, expenseId);
        requireNotClaimed(expense);
        await ctx.requireInScope(
          EXPENSE,
          "delete",
          expense.employeeId,
          expenseRecordValue(expense.shared),
        );
        await expenseRepository(tx).delete(expense.id);
        const trusted = records.trusted(tx);
        await trusted.deleteAttachments(EXPENSE_RECORD_TYPE, [expense.id]);
        await trusted.appendHistory(ctx, {
          recordType: EXPENSE_RECORD_TYPE,
          operation: "DELETED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: [{ recordId: expense.id, changes: [] }],
        });
        return expense.id;
      });
      logger.info({ expenseId: id }, "Deleted an expense");
    },
    async readExpenses(ctx, ids) {
      const valid = ids.flatMap((id) => parseUuid(id) ?? []);
      const rows = await expenseRepository(orm).findByIds(
        valid,
        await readableExpenses(ctx, property),
      );
      return new Map((await withLines(rows)).map((view) => [view.id, view]));
    },
    async readClaimExpenses(ctx, claimIds) {
      const rows = await expenseRepository(orm).findByClaimIds(
        claimIds,
        await readableExpenses(ctx, property),
      );
      return Map.groupBy(
        await withLines(rows),
        ({ claimId, rejectedFromClaimId }) => (claimId ?? rejectedFromClaimId)!,
      );
    },
    async listOwnExpenses(ctx, { statuses = null, ...page }) {
      const employeeId = ctx.user?.employeeId;
      if (!employeeId) return paginate(page, emptyList);
      const readable = await readableExpenses(ctx, property);
      const connection = await paginate(page, {
        order: { field: "SPEND_DATE", direction: "DESC" },
        keysetValues: { SPEND_DATE: EXPENSE_SORT_VALUES },
        fetch: ({ after, limit }) =>
          expenseRepository(orm).findPage(employeeId, { statuses, readable }, { after, limit }),
      });
      const views = await withLines(connection.edges.map(({ node }) => node));
      return {
        ...connection,
        edges: connection.edges.map((edge, index) => ({ ...edge, node: views[index]! })),
      };
    },
  };

  async function appendChanges(
    tx: Tx,
    ctx: SecurityContext,
    expense: StoredExpense,
    fields: ExpenseFields,
    before: readonly StoredLine[],
  ) {
    const categoryIds = [
      ...new Set([...before, ...fields.lines].map(({ categoryId }) => categoryId)),
    ];
    const names = new Map(
      (await categoryRepository(tx).findByIds(categoryIds)).map(({ id, name }) => [id, name]),
    );
    const changes = [
      ...(["spendDate", "merchant", "description"] as const).flatMap((field) =>
        expense[field] === fields[field]
          ? []
          : [{ field, oldValue: expense[field], newValue: fields[field] }],
      ),
      ...[expenseLinesChange(before, fields.lines, expense.totalCurrency, names)].filter(
        (c) => c !== null,
      ),
    ];
    if (changes.length === 0) return;
    await records.trusted(tx).appendHistory(ctx, {
      recordType: EXPENSE_RECORD_TYPE,
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [{ recordId: expense.id, changes }],
    });
  }
}

/** The expenses as views, each with its lines. */
async function viewsWithLines(orm: Orm, rows: readonly StoredExpense[]): Promise<ExpenseView[]> {
  const lines = Map.groupBy(
    await expenseRepository(orm).linesOf(rows.map(({ id }) => id)),
    ({ expenseId }) => expenseId,
  );
  return rows.map((row) => expenseView(row, lines.get(row.id) ?? []));
}

const emptyList = {
  order: { field: "SPEND_DATE" as const, direction: "DESC" as const },
  keysetValues: { SPEND_DATE: EXPENSE_SORT_VALUES },
  fetch: () => [],
};
