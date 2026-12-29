import {
  afterKeyset,
  and,
  asc,
  eq,
  inArray,
  keysetOrder,
  type KeysetRow,
  type Orm,
  orderByKeyset,
  ormOf,
  sql,
  type Tx,
} from "@getbroccoli/sdk/db";
import { z } from "zod";

import { claimWhere, type ClaimFilter } from "./claimFilter";
import { expenseClaims } from "./expenseClaimsTable";
import { expenses } from "./expensesTable";
import type { PaymentMethod } from "./statuses";

export type StoredClaim = typeof expenseClaims.$inferSelect;

/** Sort values of the newest-first order: submission time, then id. */
export const CLAIM_SORT_VALUES = z.tuple([z.coerce.date(), z.uuid()]);
export type ClaimSortValues = z.infer<typeof CLAIM_SORT_VALUES>;

/** What Mark paid stores on a claim. */
export interface ClaimPayment {
  paidOn: string;
  paymentMethod: PaymentMethod;
  paymentReference: string | null;
  paidTo: string | null;
  paymentBatchId: string;
}

/** When a claim was submitted, to the millisecond a cursor carries; the column keeps microseconds. */
export const CLAIM_SORT_TIME = sql`date_trunc('milliseconds', ${expenseClaims.submittedAt})`;

const NEWEST_FIRST = keysetOrder(
  [{ expression: CLAIM_SORT_TIME, descending: true }],
  sql`${expenseClaims.id}`,
  true,
);

/** Who approved a claim's expenses, and when. */
export interface ClaimApproval {
  employeeId: string | null;
  at: Date | null;
}

export interface ClaimRepository {
  insert(
    claim: Pick<
      StoredClaim,
      "employeeId" | "title" | "submittedTotalMinor" | "totalMinor" | "totalCurrency"
    >,
  ): Promise<StoredClaim>;
  findByIds(ids: readonly string[]): Promise<StoredClaim[]>;
  /** These employees' claims that wait for a decision. */
  findSubmitted(employeeIds: readonly string[]): Promise<StoredClaim[]>;
  /** The claim locked for update, or null. */
  lock(id: string): Promise<StoredClaim | null>;
  /** These claims locked for update, in id order. */
  lockByIds(ids: readonly string[]): Promise<StoredClaim[]>;
  withdraw(id: string): Promise<StoredClaim>;
  /** Stores a decided claim's status and the total of the expenses left in it. */
  decide(id: string, status: "to_pay" | "closed", totalMinor: bigint): Promise<void>;
  /** How many expenses wait in each of these claims, by claim id; absent when none. */
  countExpenses(claimIds: readonly string[]): Promise<Map<string, number>>;
  /** One approval of each claim's expenses, by claim id; absent when none is approved. */
  approvalsOf(claimIds: readonly string[]): Promise<Map<string, ClaimApproval>>;
  /** Stores a claim as paid, with the account snapshot only for a bank transfer. */
  markPaid(id: string, payment: ClaimPayment): Promise<StoredClaim>;
  /** Puts a paid claim back to to pay and clears what the payment stored. */
  undoPaid(id: string): Promise<StoredClaim>;
  /** The claims one Mark paid action paid. */
  findByBatch(batchId: string): Promise<StoredClaim[]>;
  /** One page of claims the filter keeps, newest submitted first. */
  findReadablePage(
    filter: ClaimFilter,
    page: { after: ClaimSortValues | null; limit: number },
  ): Promise<KeysetRow<StoredClaim, ClaimSortValues>[]>;
  /** One page of an employee's claims, newest first. */
  findPage(
    employeeId: string,
    page: { after: ClaimSortValues | null; limit: number },
  ): Promise<KeysetRow<StoredClaim, ClaimSortValues>[]>;
}

export function claimRepository(db: Orm | Tx): ClaimRepository {
  const orm = () => ormOf(db);
  return {
    async insert(claim) {
      const [row] = await orm()
        .insert(expenseClaims)
        .values({ ...claim, status: "submitted" })
        .returning();
      return row!;
    },
    findByIds: async (ids) =>
      ids.length === 0
        ? []
        : orm()
            .select()
            .from(expenseClaims)
            .where(inArray(expenseClaims.id, [...ids])),
    findSubmitted: (employeeIds) =>
      orm()
        .select()
        .from(expenseClaims)
        .where(
          and(
            inArray(expenseClaims.employeeId, [...employeeIds]),
            eq(expenseClaims.status, "submitted"),
          ),
        )
        .orderBy(asc(expenseClaims.id)),
    async lock(id) {
      const [row] = await orm()
        .select()
        .from(expenseClaims)
        .where(eq(expenseClaims.id, id))
        .for("update");
      return row ?? null;
    },
    lockByIds: async (ids) =>
      ids.length === 0
        ? []
        : orm()
            .select()
            .from(expenseClaims)
            .where(inArray(expenseClaims.id, [...ids]))
            .orderBy(asc(expenseClaims.id))
            .for("update"),
    async withdraw(id) {
      const [row] = await orm()
        .update(expenseClaims)
        .set({ status: "withdrawn" })
        .where(eq(expenseClaims.id, id))
        .returning();
      return row!;
    },
    async decide(id, status, totalMinor) {
      await orm().update(expenseClaims).set({ status, totalMinor }).where(eq(expenseClaims.id, id));
    },
    async approvalsOf(claimIds) {
      if (claimIds.length === 0) return new Map();
      const rows = await orm()
        .select({
          claimId: expenses.claimId,
          employeeId: expenses.decidedByEmployeeId,
          at: expenses.decidedAt,
        })
        .from(expenses)
        .where(and(inArray(expenses.claimId, [...claimIds]), eq(expenses.status, "approved")))
        .orderBy(asc(expenses.claimId), asc(expenses.id));
      const approvals = new Map<string, ClaimApproval>();
      for (const { claimId, ...approval } of rows) {
        if (claimId && !approvals.has(claimId)) approvals.set(claimId, approval);
      }
      return approvals;
    },
    async markPaid(id, payment) {
      const [row] = await orm()
        .update(expenseClaims)
        .set({ status: "paid", ...payment })
        .where(eq(expenseClaims.id, id))
        .returning();
      return row!;
    },
    async undoPaid(id) {
      const [row] = await orm()
        .update(expenseClaims)
        .set({
          status: "to_pay",
          paidOn: null,
          paymentMethod: null,
          paymentReference: null,
          paidTo: null,
          paymentBatchId: null,
        })
        .where(eq(expenseClaims.id, id))
        .returning();
      return row!;
    },
    findByBatch: (batchId) =>
      orm().select().from(expenseClaims).where(eq(expenseClaims.paymentBatchId, batchId)),
    async findReadablePage(filter, { after, limit }) {
      const rows = await orm()
        .select()
        .from(expenseClaims)
        .where(and(claimWhere(filter), after ? afterKeyset(NEWEST_FIRST, after) : undefined))
        .orderBy(...orderByKeyset(NEWEST_FIRST))
        .limit(limit);
      return rows.map((row) => ({ node: row, values: [row.submittedAt, row.id] }));
    },
    async countExpenses(claimIds) {
      if (claimIds.length === 0) return new Map();
      const rows = await orm()
        .select({ claimId: expenses.claimId, count: sql<number>`count(*)::int` })
        .from(expenses)
        .where(inArray(expenses.claimId, [...claimIds]))
        .groupBy(expenses.claimId);
      return new Map(rows.map(({ claimId, count }) => [claimId!, count]));
    },
    async findPage(employeeId, { after, limit }) {
      const rows = await orm()
        .select()
        .from(expenseClaims)
        .where(
          and(
            eq(expenseClaims.employeeId, employeeId),
            after ? afterKeyset(NEWEST_FIRST, after) : undefined,
          ),
        )
        .orderBy(...orderByKeyset(NEWEST_FIRST))
        .limit(limit);
      return rows.map((row) => ({ node: row, values: [row.submittedAt, row.id] }));
    },
  };
}
