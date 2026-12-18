import { and, eq, inArray, type Orm, ormOf, sql, type Tx } from "@getbroccoli/sdk/db";

import { expenseLines } from "./expenseLinesTable";
import { expenses } from "./expensesTable";

/** A submitted or approved line that counts toward a category limit. */
export interface CountedLine {
  expenseId: string;
  categoryId: string;
  spendDate: string;
  amountMinor: bigint;
}

/** Submitted and approved category lines of this employee, one row per line. */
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
    .where(
      and(
        eq(expenses.employeeId, employeeId),
        inArray(expenses.status, ["submitted", "approved"]),
        sql`${expenseLines.categoryId} is not null`,
      ),
    );
  return rows.flatMap((row) =>
    row.categoryId === null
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
