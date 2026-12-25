import { and, eq, gte, inArray, type Orm, sql } from "@getbroccoli/sdk/db";

import { expenseClaims } from "./expenseClaimsTable";
import { expenses } from "./expensesTable";

/** How much money, and how many expenses or claims hold it. */
export interface TotalRow {
  minor: bigint;
  count: number;
}

/**
 * One employee's money in `currency`: `readable` expenses still to claim, one with no total
 * counting as zero, claims sent and not yet paid, and claims paid from `paidFrom` on.
 */
export async function ownTotals(
  orm: Orm,
  employeeId: string,
  {
    currency,
    paidFrom,
    readable,
  }: { currency: string; paidFrom: string; readable: ReturnType<typeof sql> },
): Promise<{ toClaim: TotalRow; onItsWay: TotalRow; paid: TotalRow }> {
  const claims = and(
    eq(expenseClaims.employeeId, employeeId),
    eq(expenseClaims.totalCurrency, currency),
  );
  const claimed = { minor: sumOf(expenseClaims.totalMinor), count: COUNT };
  const [[toClaim], [onItsWay], [paid]] = await Promise.all([
    orm
      .select({ minor: sumOf(expenses.totalMinor), count: COUNT })
      .from(expenses)
      .where(
        and(
          eq(expenses.employeeId, employeeId),
          eq(expenses.totalCurrency, currency),
          inArray(expenses.status, ["not_claimed", "rejected"]),
          readable,
        ),
      ),
    orm
      .select(claimed)
      .from(expenseClaims)
      .where(and(claims, inArray(expenseClaims.status, ["submitted", "to_pay"]))),
    orm
      .select(claimed)
      .from(expenseClaims)
      .where(and(claims, eq(expenseClaims.status, "paid"), gte(expenseClaims.paidOn, paidFrom))),
  ]);
  return { toClaim: totalRow(toClaim), onItsWay: totalRow(onItsWay), paid: totalRow(paid) };
}

const COUNT = sql<number>`count(*)::int`;

function sumOf(column: typeof expenses.totalMinor | typeof expenseClaims.totalMinor) {
  return sql<string>`coalesce(sum(${column}), 0)::text`;
}

function totalRow(row: { minor: string; count: number } | undefined): TotalRow {
  return { minor: BigInt(row?.minor ?? 0), count: row?.count ?? 0 };
}
