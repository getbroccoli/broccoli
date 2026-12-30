import type { Orm, Tx } from "@getbroccoli/sdk/db";

import { findExpenseTexts } from "../db";

/** What each expense is called in tasks, emails and refusals, by expense id. */
export async function expenseNames(
  db: Orm | Tx,
  expenses: readonly { id: string }[],
): Promise<Map<string, string>> {
  const texts = await findExpenseTexts(
    db,
    expenses.map(({ id }) => id),
  );
  return new Map([...texts].map(([id, { name }]) => [id, name]));
}
