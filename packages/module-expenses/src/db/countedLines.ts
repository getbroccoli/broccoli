import { and, eq, inArray, isNotNull, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { expenseClaims } from "./expenseClaimsTable";
import { expenseLines } from "./expenseLinesTable";
import { expenses } from "./expensesTable";

/** A submitted or approved line on a claim, paid ones included. */
export interface CountedLine {
  expenseId: string;
  categoryId: string;
  spendDate: string;
  amountMinor: bigint;
  /** What the line pays when its limit cut it, else null. */
  paysMinor: bigint | null;
  claimPaid: boolean;
}

/** Category lines that count toward a limit: submitted or approved, in a claim. */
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
      paysMinor: expenseLines.paysMinor,
      claimStatus: expenseClaims.status,
    })
    .from(expenseLines)
    .innerJoin(expenses, eq(expenseLines.expenseId, expenses.id))
    .innerJoin(expenseClaims, eq(expenses.claimId, expenseClaims.id))
    .where(
      and(
        eq(expenses.employeeId, employeeId),
        inArray(expenses.status, ["submitted", "approved"]),
        isNotNull(expenseLines.categoryId),
        isNotNull(expenses.spendDate),
      ),
    );
  return rows.flatMap(({ claimStatus, categoryId, spendDate, amountMinor, ...row }) =>
    categoryId === null || spendDate === null || amountMinor === null
      ? []
      : [{ ...row, categoryId, spendDate, amountMinor, claimPaid: claimStatus === "paid" }],
  );
}
