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

import { expenseClaims } from "./expenseClaimsTable";
import { expenses } from "./expensesTable";
import type { ClaimStatus, PaymentMethod } from "./statuses";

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

const NEWEST_FIRST = keysetOrder(
  [{ expression: sql`${expenseClaims.submittedAt}`, descending: true }],
  sql`${expenseClaims.id}`,
  true,
);

export interface ClaimRepository {
  insert(
    claim: Pick<
      StoredClaim,
      "employeeId" | "title" | "submittedTotalMinor" | "totalMinor" | "totalCurrency"
    >,
  ): Promise<StoredClaim>;
  findByIds(ids: readonly string[]): Promise<StoredClaim[]>;
  /** The claim locked for update, or null. */
  lock(id: string): Promise<StoredClaim | null>;
  /** These claims locked for update, in id order. */
  lockByIds(ids: readonly string[]): Promise<StoredClaim[]>;
  withdraw(id: string): Promise<StoredClaim>;
  /** Stores a decided claim's status and the total of the expenses left in it. */
  decide(id: string, status: "to_pay" | "closed", totalMinor: bigint): Promise<void>;
  /** How many expenses wait in each of these claims, by claim id; absent when none. */
  countExpenses(claimIds: readonly string[]): Promise<Map<string, number>>;
  /** The employee who approved one expense of each claim, by claim id; absent when none did. */
  approversOf(claimIds: readonly string[]): Promise<Map<string, string | null>>;
  /** Stores a claim as paid, with the account snapshot only for a bank transfer. */
  markPaid(id: string, payment: ClaimPayment): Promise<StoredClaim>;
  /** Puts a paid claim back to to pay and clears what the payment stored. */
  undoPaid(id: string): Promise<StoredClaim>;
  /** The claims one Mark paid action paid. */
  findByBatch(batchId: string): Promise<StoredClaim[]>;
  /**
   * One page of claims the caller may read, newest first. `employeeIds` null is every employee;
   * an empty list is nobody.
   */
  findReadablePage(
    filter: { statuses: readonly ClaimStatus[] | null; employeeIds: readonly string[] | null },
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
    async approversOf(claimIds) {
      if (claimIds.length === 0) return new Map();
      const rows = await orm()
        .select({
          claimId: expenses.claimId,
          decidedByEmployeeId: expenses.decidedByEmployeeId,
        })
        .from(expenses)
        .where(and(inArray(expenses.claimId, [...claimIds]), eq(expenses.status, "approved")))
        .orderBy(asc(expenses.claimId), asc(expenses.id));
      const approvers = new Map<string, string | null>();
      for (const row of rows) {
        if (row.claimId && !approvers.has(row.claimId)) {
          approvers.set(row.claimId, row.decidedByEmployeeId);
        }
      }
      return approvers;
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
    async findReadablePage({ statuses, employeeIds }, { after, limit }) {
      if (employeeIds && employeeIds.length === 0) return [];
      const rows = await orm()
        .select()
        .from(expenseClaims)
        .where(
          and(
            employeeIds ? inArray(expenseClaims.employeeId, [...employeeIds]) : undefined,
            statuses ? inArray(expenseClaims.status, [...statuses]) : undefined,
            after ? afterKeyset(NEWEST_FIRST, after) : undefined,
          ),
        )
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
