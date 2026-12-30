import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { categoryRepository, type ExpenseFields, type StoredExpense, type StoredLine } from "../db";
import { expenseLinesChange } from "../domain";

import { announceExpense } from "./announceChange";
import type { ExpensesDependencies } from "./dependencies";
import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

/**
 * History for a changed expense: the fields that differ, and the lines when they differ. An
 * unshared one is its employee's draft, so its change is announced without history.
 */
export async function appendExpenseChanges(
  records: ExpensesDependencies["records"],
  tx: Tx,
  ctx: SecurityContext,
  expense: StoredExpense,
  fields: ExpenseFields,
  before: readonly StoredLine[],
) {
  if (expense.shared === "false") {
    announceExpense(tx, expense.id);
    return;
  }
  const categoryIds = [
    ...new Set(
      [...before, ...fields.lines].flatMap(({ categoryId }) => (categoryId ? [categoryId] : [])),
    ),
  ];
  const names = new Map(
    (await categoryRepository(tx).findByIds(categoryIds)).map(({ id, name }) => [id, name]),
  );
  const changes = [
    ...(["spendDate", "merchant", "description"] as const).flatMap((field) =>
      expense[field] === fields[field]
        ? []
        : [{ field, oldValue: expense[field], newValue: fields[field] }],
    ),
    ...(expense.people === fields.people
      ? []
      : [{ field: "people", oldValue: `${expense.people}`, newValue: `${fields.people}` }]),
    ...[
      expenseLinesChange(before, fields.lines, expense.totalCurrency, names, expense.kind),
    ].filter((change) => change !== null),
  ];
  if (changes.length === 0) return;
  await records.trusted(tx).appendHistory(ctx, {
    recordType: EXPENSE_RECORD_TYPE,
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [{ recordId: expense.id, changes }],
  });
}
