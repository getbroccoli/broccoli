import {
  afterKeyset,
  and,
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

export type StoredClaim = typeof expenseClaims.$inferSelect;

/** Sort values of the newest-first order: submission time, then id. */
export const CLAIM_SORT_VALUES = z.tuple([z.coerce.date(), z.uuid()]);
export type ClaimSortValues = z.infer<typeof CLAIM_SORT_VALUES>;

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
  withdraw(id: string): Promise<StoredClaim>;
  /** Stores a decided claim's status and the total of the expenses left in it. */
  decide(id: string, status: "to_pay" | "closed", totalMinor: bigint): Promise<void>;
  /** How many expenses wait in each of these claims, by claim id; absent when none. */
  countExpenses(claimIds: readonly string[]): Promise<Map<string, number>>;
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
