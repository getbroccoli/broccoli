import {
  afterKeyset,
  and,
  asc,
  eq,
  inArray,
  keysetOrder,
  type KeysetRow,
  or,
  type Orm,
  orderByKeyset,
  ormOf,
  sql,
  type Tx,
} from "@getbroccoli/sdk/db";
import { z } from "zod";

import { countedCategoryLines, type CountedLine } from "./countedLines";
import { expenseLines } from "./expenseLinesTable";
import type { ExpenseFields, ExpenseLineWrite } from "./expenseFields";
import { expenses } from "./expensesTable";
import { mileageRepository, type MileageWrite } from "./mileageRepository";
import { perDiemRepository, type PerDiemWrite } from "./perDiemRepository";
import type { ExpenseStatus } from "./statuses";
import type { LineRow, StoredLine, StoredWaitingLine } from "./storedLines";
import { isPriced, isWaiting } from "./storedLines";

/** A SQL condition, such as the readable condition of a records list. */
type Condition = ReturnType<typeof sql>;

export type StoredExpense = typeof expenses.$inferSelect;

/** How a claim's approver decided one of its expenses. */
export interface ExpenseDecision {
  id: string;
  status: "approved" | "rejected";
  comment: string | null;
}

export type { CountedLine } from "./countedLines";

/** Sort values of the newest-spend-first order: spend date, then id. */
export const EXPENSE_SORT_VALUES = z.tuple([z.iso.date(), z.uuid()]);
export type ExpenseSortValues = z.infer<typeof EXPENSE_SORT_VALUES>;

/** A draft has no spend date, so the list uses the London day it was created. */
const LIST_SPEND_DAY = sql<string>`coalesce(${expenses.spendDate}, (${expenses.createdAt} at time zone 'Europe/London')::date)::text`;

const NEWEST_SPEND_FIRST = keysetOrder(
  [{ expression: LIST_SPEND_DAY, descending: true }],
  sql`${expenses.id}`,
  true,
);

const EARLIEST_SPEND_FIRST = keysetOrder(
  [{ expression: sql`${expenses.spendDate}`, descending: false }],
  sql`${expenses.id}`,
  false,
);

export interface ExpenseRepository {
  /** Stores a not-claimed, unshared expense with its lines. */
  insert(employeeId: string, fields: ExpenseFields): Promise<StoredExpense>;
  /** The expenses among these ids that `readable` lets through, if given. */
  findByIds(ids: readonly string[], readable?: Condition): Promise<StoredExpense[]>;
  /**
   * The expenses in these claims or rejected out of them that `readable` lets through, if given,
   * earliest spend first.
   */
  findByClaimIds(claimIds: readonly string[], readable?: Condition): Promise<StoredExpense[]>;
  /** These expenses, locked for update, in id order. */
  lockByIds(ids: readonly string[]): Promise<StoredExpense[]>;
  /** The priced lines of these expenses, by position. Lines waiting for a rate are left out. */
  linesOf(expenseIds: readonly string[]): Promise<StoredLine[]>;
  /** The lines of these expenses that wait for a rate, by position. A priced expense has none. */
  waitingLinesOf(expenseIds: readonly string[]): Promise<StoredWaitingLine[]>;
  /** Every expense of this employee that `readable` lets through. */
  findByEmployee(employeeId: string, readable: Condition): Promise<StoredExpense[]>;
  /**
   * Every expense of this employee, including a draft this caller cannot read. Only a duplicate
   * check may use it, and it must not show that draft's name.
   */
  findAllByEmployee(employeeId: string): Promise<StoredExpense[]>;
  /**
   * Submitted and approved lines of this employee, paid claims included, one row per line, so a
   * check can leave a claim's own lines out of the sum.
   */
  countedLines(employeeId: string): Promise<CountedLine[]>;
  /** Replaces an expense's fields and all its lines. */
  replace(id: string, fields: ExpenseFields): Promise<StoredExpense>;
  delete(id: string): Promise<void>;
  /**
   * Puts these expenses in a claim, shared from now on, forgetting any earlier decision. `pays`
   * holds the lines a limit cut and what each one pays.
   */
  markClaimed(
    ids: readonly string[],
    claimId: string,
    pays: ReadonlyMap<string, bigint>,
  ): Promise<void>;
  /** Stores each decision: approved ones stay in their claim, rejected ones leave it uncut. */
  decide(
    claimId: string,
    decisions: readonly ExpenseDecision[],
    byEmployeeId: string | null,
  ): Promise<void>;
  /** Takes every expense out of a claim, back to not claimed and uncut; returns their ids. */
  releaseClaim(claimId: string): Promise<string[]>;
  /** An employee's mileage expenses that are still not claimed. */
  findOpenMileage(employeeId: string): Promise<StoredExpense[]>;
  /** The lines of the approved expenses still in the claim. */
  approvedLines(claimId: string): Promise<Pick<StoredLine, "id" | "amountMinor" | "paysMinor">[]>;
  /**
   * The expenses sent back with this one: the same employee, decision time and reason. Empty when
   * this expense is not rejected.
   */
  findSentBackWith(expenseId: string): Promise<StoredExpense[]>;
  /** One page of the expenses `readable` lets through, newest spend first. */
  findReadablePage(
    filter: { statuses: readonly ExpenseStatus[] | null; readable: Condition },
    page: { after: ExpenseSortValues | null; limit: number },
  ): Promise<KeysetRow<StoredExpense, ExpenseSortValues>[]>;
  /** One page of an employee's expenses that `readable` lets through, newest spend first. */
  findPage(
    employeeId: string,
    filter: { statuses: readonly ExpenseStatus[] | null; readable: Condition },
    page: { after: ExpenseSortValues | null; limit: number },
  ): Promise<KeysetRow<StoredExpense, ExpenseSortValues>[]>;
}

export function expenseRepository(db: Orm | Tx): ExpenseRepository {
  const orm = () => ormOf(db);
  const spendPage = async (
    where: ReturnType<typeof and>,
    { after, limit }: { after: ExpenseSortValues | null; limit: number },
  ): Promise<KeysetRow<StoredExpense, ExpenseSortValues>[]> => {
    const rows = await orm()
      .select({ expense: expenses, spendDay: LIST_SPEND_DAY })
      .from(expenses)
      .where(and(where, after ? afterKeyset(NEWEST_SPEND_FIRST, after) : undefined))
      .orderBy(...orderByKeyset(NEWEST_SPEND_FIRST))
      .limit(limit);
    return rows.map(({ expense, spendDay }) => ({ node: expense, values: [spendDay, expense.id] }));
  };
  const lineRows = async (expenseIds: readonly string[]): Promise<LineRow[]> =>
    expenseIds.length === 0
      ? []
      : orm()
          .select()
          .from(expenseLines)
          .where(inArray(expenseLines.expenseId, [...expenseIds]))
          .orderBy(asc(expenseLines.expenseId), asc(expenseLines.position));
  const insertLines = async (expenseId: string, lines: readonly ExpenseLineWrite[]) => {
    await orm()
      .insert(expenseLines)
      .values(lines.map((line) => ({ ...line, expenseId })));
  };
  const writeMileage = async (
    expenseId: string,
    mileage: MileageWrite | null,
    replace: boolean,
  ) => {
    if (!mileage) return;
    const journeys = mileageRepository(db);
    if (replace) await journeys.replace(expenseId, mileage);
    else await journeys.insert(expenseId, mileage);
  };
  const clearPays = async (expenseIds: readonly string[]) => {
    if (expenseIds.length === 0) return;
    await orm()
      .update(expenseLines)
      .set({ paysMinor: null })
      .where(inArray(expenseLines.expenseId, [...expenseIds]));
  };
  const writePerDiem = async (expenseId: string, perDiem: PerDiemWrite | null) => {
    if (perDiem) await perDiemRepository(db).save(expenseId, perDiem);
  };
  return {
    async insert(employeeId, { lines, mileage, perDiem, ...fields }) {
      const [row] = await orm()
        .insert(expenses)
        .values({ ...fields, employeeId, status: "not_claimed" })
        .returning();
      await insertLines(row!.id, lines);
      await writeMileage(row!.id, mileage, false);
      await writePerDiem(row!.id, perDiem);
      return row!;
    },
    findByIds: async (ids, readable) =>
      ids.length === 0
        ? []
        : orm()
            .select()
            .from(expenses)
            .where(and(inArray(expenses.id, [...ids]), readable))
            .orderBy(asc(expenses.id)),
    findByClaimIds: async (claimIds, readable) =>
      claimIds.length === 0
        ? []
        : orm()
            .select()
            .from(expenses)
            .where(
              and(
                or(
                  inArray(expenses.claimId, [...claimIds]),
                  inArray(expenses.rejectedFromClaimId, [...claimIds]),
                ),
                readable,
              ),
            )
            .orderBy(...orderByKeyset(EARLIEST_SPEND_FIRST)),
    lockByIds: async (ids) =>
      ids.length === 0
        ? []
        : orm()
            .select()
            .from(expenses)
            .where(inArray(expenses.id, [...ids]))
            .orderBy(asc(expenses.id))
            .for("update"),
    linesOf: async (expenseIds) => (await lineRows(expenseIds)).filter(isPriced),
    waitingLinesOf: async (expenseIds) => (await lineRows(expenseIds)).filter(isWaiting),
    async replace(id, { lines, mileage, perDiem, ...fields }) {
      const [row] = await orm().update(expenses).set(fields).where(eq(expenses.id, id)).returning();
      await orm().delete(expenseLines).where(eq(expenseLines.expenseId, id));
      await insertLines(id, lines);
      await writeMileage(id, mileage, true);
      await writePerDiem(id, perDiem);
      return row!;
    },
    async delete(id) {
      await orm().delete(expenses).where(eq(expenses.id, id));
    },
    async markClaimed(ids, claimId, pays) {
      await orm()
        .update(expenses)
        .set({
          claimId,
          status: "submitted",
          shared: "true",
          decidedAt: null,
          decidedByEmployeeId: null,
          decisionComment: null,
          rejectedFromClaimId: null,
        })
        .where(inArray(expenses.id, [...ids]));
      for (const [lineId, paysMinor] of pays) {
        await orm().update(expenseLines).set({ paysMinor }).where(eq(expenseLines.id, lineId));
      }
    },
    async decide(claimId, decisions, byEmployeeId) {
      for (const { id, status, comment } of decisions) {
        const rejected = status === "rejected";
        await orm()
          .update(expenses)
          .set({
            status,
            claimId: rejected ? null : claimId,
            rejectedFromClaimId: rejected ? claimId : null,
            decidedAt: sql`now()`,
            decidedByEmployeeId: byEmployeeId,
            decisionComment: comment,
          })
          .where(eq(expenses.id, id));
      }
      await clearPays(decisions.filter(({ status }) => status === "rejected").map(({ id }) => id));
    },
    async approvedLines(claimId) {
      const lines = await orm()
        .select({
          id: expenseLines.id,
          amountMinor: expenseLines.amountMinor,
          paysMinor: expenseLines.paysMinor,
        })
        .from(expenseLines)
        .innerJoin(expenses, eq(expenseLines.expenseId, expenses.id))
        .where(and(eq(expenses.claimId, claimId), eq(expenses.status, "approved")));
      return lines.filter(isPriced);
    },
    async findSentBackWith(expenseId) {
      const [expense] = await orm().select().from(expenses).where(eq(expenses.id, expenseId));
      if (!expense?.decidedAt || expense.status !== "rejected") return [];
      // A JS Date drops microseconds, so comparing decidedAt in the app misses this row.
      return orm()
        .select()
        .from(expenses)
        .where(
          and(
            eq(expenses.employeeId, expense.employeeId),
            eq(expenses.status, "rejected"),
            sql`${expenses.decidedAt} = (select decided_at from expenses where id = ${expense.id})`,
            expense.decisionComment === null
              ? sql`${expenses.decisionComment} is null`
              : eq(expenses.decisionComment, expense.decisionComment),
          ),
        )
        .orderBy(asc(expenses.id));
    },
    findReadablePage({ statuses, readable }, page) {
      return spendPage(
        and(statuses ? inArray(expenses.status, [...statuses]) : undefined, readable),
        page,
      );
    },
    async releaseClaim(claimId) {
      const rows = await orm()
        .update(expenses)
        .set({ claimId: null, status: "not_claimed" })
        .where(eq(expenses.claimId, claimId))
        .returning({ id: expenses.id });
      const ids = rows.map(({ id }) => id).sort();
      await clearPays(ids);
      return ids;
    },
    findByEmployee: (employeeId, readable) =>
      orm()
        .select()
        .from(expenses)
        .where(and(eq(expenses.employeeId, employeeId), readable)),
    findAllByEmployee: (employeeId) =>
      orm().select().from(expenses).where(eq(expenses.employeeId, employeeId)),
    countedLines: (employeeId) => countedCategoryLines(db, employeeId),
    findOpenMileage: (employeeId) =>
      orm()
        .select()
        .from(expenses)
        .where(
          and(
            eq(expenses.employeeId, employeeId),
            eq(expenses.kind, "mileage"),
            eq(expenses.status, "not_claimed"),
          ),
        ),
    findPage(employeeId, { statuses, readable }, page) {
      return spendPage(
        and(
          eq(expenses.employeeId, employeeId),
          statuses ? inArray(expenses.status, [...statuses]) : undefined,
          readable,
        ),
        page,
      );
    },
  };
}
