import type { Orm, Tx } from "@getbroccoli/sdk/db";

import { mileageRepository, type StoredExpense } from "../db";
import { expenseName } from "../domain";

/** What each expense is called in tasks, emails and refusals, by expense id. */
export async function expenseNames(
  db: Orm | Tx,
  expenses: readonly StoredExpense[],
): Promise<Map<string, string>> {
  const mileageIds = expenses.filter(({ kind }) => kind === "mileage").map(({ id }) => id);
  const journeys = new Map(
    (await mileageRepository(db).findByExpenseIds(mileageIds)).map((row) => [row.expenseId, row]),
  );
  return new Map(
    expenses.map((expense) => [expense.id, expenseName(expense, journeys.get(expense.id))]),
  );
}
