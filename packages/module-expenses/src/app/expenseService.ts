import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import {
  type Connection,
  type KeysetRow,
  type ListArgs,
  type PageArgs,
  paginate,
  type Tx,
} from "@getbroccoli/sdk/db";
import type { ReceiptReadResult } from "@getbroccoli/sdk/files";
import type { HistoryLine } from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  EXPENSE_SORT_VALUES,
  expenseRepository,
  expenseSettingsRepository,
  type ExpenseSortValues,
  type ExpenseStatus,
  receiptStore,
  type StoredExpense,
} from "../db";
import { MANAGE_SETTINGS } from "./categoryService";
import type { ExpensesDependencies } from "./dependencies";
import { appendExpenseChanges } from "./expenseChanges";
import { type ExpenseInput, expenseFields } from "./expenseInput";
import type { MileageInput, MileageQuoteRequest, MileageQuoteView } from "./mileage";
import { mileageDistanceOperations, type MileageDistanceOperations } from "./mileageDistance";
import { mileageOperations } from "./mileageOperations";
import { perDiemOperations, type PerDiemOperations } from "./perDiemOperations";
import type { AppendChanges } from "./pricedExpenseWrites";
import { refreshOpenMileage } from "./mileageReprice";
import type { MileageRateInput, MileageRateView } from "./mileageRates";
import {
  canRecordExpense,
  EXPENSE,
  EXPENSE_RECORD_TYPE,
  expenseProperty,
  expenseRecordValue,
  lockReadableExpense,
  readableExpenses,
  requireNewExpense,
  requireNotClaimed,
} from "./expenseRecordType";
import { type ExpenseView, expenseViews } from "./expenseView";
import { keepReceiptFields } from "./receiptMarks";
import { receiptOperations, type SyncReceiptInput } from "./receiptOperations";

/** An employee's own expenses: recorded, changed and deleted until claimed. */
export interface ExpenseService extends PerDiemOperations, MileageDistanceOperations {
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
  /** The expenses the caller may read, newest spend first, of these statuses when given. */
  listExpenses(
    ctx: SecurityContext,
    args: ListArgs<"SPEND_DATE"> & { statuses?: readonly ExpenseStatus[] | null },
  ): Promise<Connection<ExpenseView>>;
  /** An expense's history, newest first, for who may read the expense. */
  readHistory(
    ctx: SecurityContext,
    expenseId: string,
    args: PageArgs,
  ): Promise<Connection<HistoryLine>>;
  /** The company currency, which a new expense is kept in, for screens that add up amounts as typed. */
  readCurrency(ctx: SecurityContext): Promise<string>;
  /** Records an unshared, not-claimed mileage expense of the caller. */
  createMileage(ctx: SecurityContext, input: MileageInput): Promise<ExpenseView>;
  /** Replaces a not-claimed mileage expense; CONFLICT once it waits in a claim. */
  updateMileage(
    ctx: SecurityContext,
    input: MileageInput & { expenseId: string },
  ): Promise<ExpenseView>;
  /** The price of a journey now, without storing it. `expenseId` is left out of the miles counted. */
  mileageQuote(ctx: SecurityContext, input: MileageQuoteRequest): Promise<MileageQuoteView>;
  /** The mileage rates in force today. Any signed-in caller. */
  listMileageRates(ctx: SecurityContext): Promise<MileageRateView[]>;
  /** Sets company pence on the rate rows in force today. HMRC pence stay as seeded. */
  updateMileageRates(ctx: SecurityContext, input: readonly MileageRateInput[]): Promise<void>;
  /** The foreign-rate tolerance, a whole percent. Any signed-in caller. */
  readExpenseSettings(ctx: SecurityContext): Promise<{ foreignRateTolerancePercent: number }>;
  /** Sets the foreign-rate tolerance. Needs expenses settings. */
  updateExpenseSettings(
    ctx: SecurityContext,
    input: { foreignRateTolerancePercent: number },
  ): Promise<void>;
  /** True once the daily job has stored a rate. Any signed-in caller. */
  ratesAvailable(ctx: SecurityContext): Promise<boolean>;
  /** The ECB rate into `into`, or the company currency, on `on`. Null without one. Any signed-in caller. */
  readExchangeRate(
    ctx: SecurityContext,
    input: { currency: string; on: string; into?: string | null },
  ): Promise<{ rate: string; rateDate: string } | null>;
  /** An empty receipt the caller can fill from a scan or by typing. */
  prepareReceipt(ctx: SecurityContext): Promise<ExpenseView>;
  /** Queues a reading, or clears the fields that file filled when `removed` is set. */
  syncReceipt(ctx: SecurityContext, input: SyncReceiptInput): Promise<ExpenseView>;
  /** Applies one published receipt reading inside the caller's transaction. */
  applyReceiptRead(tx: Tx, event: { attachmentId: string } & ReceiptReadResult): Promise<void>;
  /** Whether the caller may record an expense; no while acting as someone, as it starts private. */
  canRecord(ctx: SecurityContext): Promise<boolean>;
  /** Whether this workspace can read receipts. Any signed-in caller. */
  receiptReadingAvailable(ctx: SecurityContext): Promise<boolean>;
}

export function createExpenseService(dependencies: ExpensesDependencies): ExpenseService {
  const { orm, transact, logger, records, companyCurrency, exchangeRates } = dependencies;
  const property = expenseProperty(orm);
  const withLines = (rows: readonly StoredExpense[]) => expenseViews(orm, rows);
  const readOne = async (id: string) =>
    (await withLines(await expenseRepository(orm).findByIds([id])))[0]!;
  const pricedWrites = {
    ...dependencies,
    readOne,
    appendChanges: (...args: Parameters<AppendChanges>) => appendExpenseChanges(records, ...args),
  };
  return {
    readCurrency: (ctx) => companyCurrency.read(ctx),
    readHistory: (ctx, expenseId, args) =>
      records.readHistory(ctx, EXPENSE_RECORD_TYPE, expenseId, args),
    canRecord: (ctx) => canRecordExpense(records, ctx),
    async createExpense(ctx, input) {
      const employeeId = await requireNewExpense(records, ctx);
      const currency = await companyCurrency.read(ctx);
      const created = await transact(async (tx) => {
        const fields = await expenseFields(tx, input, currency, exchangeRates);
        const expense = await expenseRepository(tx).insert(employeeId, fields);
        await records.trusted(tx).appendHistory(ctx, {
          recordType: EXPENSE_RECORD_TYPE,
          operation: "CREATED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: [{ recordId: expense.id, changes: [] }],
        });
        return expense;
      });
      logReceipt(logger, created.id, input, "Recorded an expense");
      return readOne(created.id);
    },
    async changeExpense(caller, { expenseId, ...input }) {
      requireAgentWriteScope(caller);
      const id = await transact(async (tx) => {
        const ctx = records.securityForWrite(caller, tx);
        const expense = await lockReadableExpense(ctx, tx, expenseId);
        requireNotClaimed(expense);
        if (expense.kind !== "receipt") throw invalidInput([{ field: "kind", code: "invalid" }]);
        await ctx.requireInScope(
          EXPENSE,
          "update",
          expense.employeeId,
          expenseRecordValue(expense.shared),
        );
        const kept = { people: expense.people, ...input };
        const priced = await expenseFields(tx, kept, expense.totalCurrency, exchangeRates);
        const repository = expenseRepository(tx);
        const before = await repository.linesOf([expense.id]);
        const { fields, marks } = keepReceiptFields(expense, priced, before);
        await repository.replace(expense.id, fields);
        await receiptStore(tx).setMarks(expense.id, marks);
        // An unshared expense is its employee's draft: only its creation and deletion are history.
        if (expense.shared === "true") {
          await appendExpenseChanges(records, tx, ctx, expense, fields, before);
        }
        return expense.id;
      });
      logReceipt(logger, id, input, "Changed an expense");
      return readOne(id);
    },
    async deleteExpense(caller, expenseId) {
      requireAgentWriteScope(caller);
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
      return new Map(
        (await presentMileage(transact, withLines, rows)).map((view) => [view.id, view]),
      );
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
    async listExpenses(ctx, { statuses = null, ...page }) {
      const readable = await readableExpenses(ctx, property);
      return expensesPage(transact, page, withLines, ({ after, limit }) =>
        expenseRepository(orm).findReadablePage({ statuses, readable }, { after, limit }),
      );
    },
    async listOwnExpenses(ctx, { statuses = null, ...page }) {
      const employeeId = ctx.user?.employeeId;
      if (!employeeId) return paginate(page, emptyList);
      const readable = await readableExpenses(ctx, property);
      return expensesPage(transact, page, withLines, ({ after, limit }) =>
        expenseRepository(orm).findPage(employeeId, { statuses, readable }, { after, limit }),
      );
    },
    async readExpenseSettings(ctx) {
      if (!ctx.user && !ctx.isSystem) ctx.requireSystem();
      return expenseSettingsRepository(orm).read();
    },
    async updateExpenseSettings(ctx, { foreignRateTolerancePercent }) {
      ctx.require(MANAGE_SETTINGS);
      if (
        !Number.isInteger(foreignRateTolerancePercent) ||
        foreignRateTolerancePercent < 0 ||
        foreignRateTolerancePercent > 100
      ) {
        throw invalidInput([{ field: "foreignRateTolerancePercent", code: "invalid" }]);
      }
      await expenseSettingsRepository(orm).update(foreignRateTolerancePercent);
    },
    ratesAvailable: (ctx) => exchangeRates.available(ctx),
    ...mileageDistanceOperations(dependencies.drivingDistances),
    async readExchangeRate(ctx, { currency, on, into }) {
      if (!ctx.user && !ctx.isSystem) ctx.requireSystem();
      const to = into ?? (await companyCurrency.read(ctx));
      return transact((tx) => exchangeRates.rateFor(tx, { from: currency, to, on }));
    },
    ...receiptOperations(dependencies, readOne),
    ...mileageOperations(pricedWrites),
    ...perDiemOperations(pricedWrites),
  };
}

function logReceipt(
  logger: ExpensesDependencies["logger"],
  expenseId: string,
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
    },
    message,
  );
}

/** Not-claimed mileage is priced again before it is shown. */
async function presentMileage(
  transact: ExpensesDependencies["transact"],
  withLines: (rows: readonly StoredExpense[]) => Promise<ExpenseView[]>,
  rows: readonly StoredExpense[],
): Promise<ExpenseView[]> {
  const open = rows.some((row) => row.kind === "mileage" && row.status === "not_claimed");
  if (!open) return withLines(rows);
  const updates = await transact((tx) => refreshOpenMileage(tx, rows));
  return withLines(rows.map((row) => updates.get(row.id) ?? row));
}

/** One page of expenses, with not-claimed mileage priced again before it is shown. */
function expensesPage(
  transact: ExpensesDependencies["transact"],
  page: ListArgs<"SPEND_DATE">,
  withLines: (rows: readonly StoredExpense[]) => Promise<ExpenseView[]>,
  fetch: (query: {
    after: ExpenseSortValues | null;
    limit: number;
  }) => Promise<KeysetRow<StoredExpense, ExpenseSortValues>[]>,
) {
  return paginate(page, {
    order: { field: "SPEND_DATE", direction: "DESC" },
    keysetValues: { SPEND_DATE: EXPENSE_SORT_VALUES },
    fetch,
  }).then(async (connection) => {
    const nodes = await presentMileage(
      transact,
      withLines,
      connection.edges.map(({ node }) => node),
    );
    return {
      ...connection,
      edges: connection.edges.map((edge, index) => ({ ...edge, node: nodes[index]! })),
    };
  });
}

const emptyList = {
  order: { field: "SPEND_DATE" as const, direction: "DESC" as const },
  keysetValues: { SPEND_DATE: EXPENSE_SORT_VALUES },
  fetch: () => [],
};
