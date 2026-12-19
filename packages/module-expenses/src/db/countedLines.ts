import { and, eq, inArray, isNotNull, ne, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { expenseClaims } from "./expenseClaimsTable";
import { expenseLines } from "./expenseLinesTable";
import { expenses } from "./expensesTable";

/** A submitted or approved line on a claim that is not yet paid. */
export interface CountedLine {
  expenseId: string;
  categoryId: string;
  spendDate: string;
  amountMinor: bigint;
}

/** Category lines that still count toward a limit: submitted or approved, and not on a paid claim. */
export async function countedCategoryLines(
  db: Orm | Tx,
  employeeId: string,
): Promise<CountedLine[]> {
  const rows = await ormOf(db)
    .select({
      expenseId: expenses.id,
      categoryId: expenseLines.categoryId,
      spendDate: expenses.spendDate,
      amountMinor: expenseLines.amountMinor,
    })
    .from(expenseLines)
    .innerJoin(expenses, eq(expenseLines.expenseId, expenses.id))
    .innerJoin(expenseClaims, eq(expenses.claimId, expenseClaims.id))
    .where(
      and(
        eq(expenses.employeeId, employeeId),
        inArray(expenses.status, ["submitted", "approved"]),
        ne(expenseClaims.status, "paid"),
        isNotNull(expenseLines.categoryId),
        isNotNull(expenses.spendDate),
      ),
    );
  return rows.flatMap((row) =>
    row.categoryId === null || row.spendDate === null
      ? []
      : [
          {
            expenseId: row.expenseId,
            categoryId: row.categoryId,
            spendDate: row.spendDate,
            amountMinor: row.amountMinor,
          },
        ],
  );
}
