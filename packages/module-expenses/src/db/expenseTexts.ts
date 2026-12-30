import { eq, inArray, type Orm, ormOf, sql, type Tx } from "@getbroccoli/sdk/db";

import { kindName } from "../domain";
import { expenseCategories } from "./expenseCategoriesTable";
import { expenseLines } from "./expenseLinesTable";
import { expenseMileage } from "./expenseMileageTable";
import { expenses } from "./expensesTable";

/** What an expense is called and the categories it is under, as a list and a task show them. */
export interface ExpenseTexts {
  name: string;
  /** "Accommodation, Meals"; null while no line has a category. */
  category: string | null;
}

/** The texts of the expenses among these ids that exist, by id. */
export async function findExpenseTexts(
  db: Orm | Tx,
  ids: readonly string[],
): Promise<Map<string, ExpenseTexts>> {
  if (ids.length === 0) return new Map();
  const rows = await ormOf(db)
    .select({
      id: expenses.id,
      // Nested, so the columns inside keep their table's name.
      name: sql<string>`${expenseNameSql()}`,
      category: sql<string | null>`${expenseCategorySql()}`,
    })
    .from(expenses)
    .where(inArray(expenses.id, [...ids]));
  return new Map(rows.map(({ id, ...texts }) => [id, texts]));
}

/**
 * An expense in text, as the screens name it: its merchant, "Mileage · 38 miles to York and back"
 * or "Per diem · Client visit"; never null.
 */
export function expenseNameSql() {
  const back = sql`case when ${expenseMileage.returnJourney} then ' and back' else '' end`;
  const miles = sql`rtrim(to_char(${expenseMileage.miles}, 'FM99,990.9'), '.')`;
  const journey = sql`(select ' · ' || ${miles} || ' miles to ' || ${expenseMileage.destination} || ${back}
    from ${expenseMileage} where ${eq(expenseMileage.expenseId, expenses.id)})`;
  return sql`case ${expenses.kind}
    when 'mileage' then ${kindText("mileage")} || coalesce(${journey}, '')
    when 'per_diem' then ${kindText("per_diem")} || coalesce(' · ' || nullif(${expenses.description}, ''), '')
    else coalesce(${expenses.merchant}, ${kindText("receipt")}) end`;
}

/** The distinct categories of an expense's lines in one text; a journey or a per diem is its own. */
export function expenseCategorySql() {
  return sql`case ${expenses.kind}
    when 'mileage' then ${kindText("mileage")}
    when 'per_diem' then ${kindText("per_diem")}
    else (select string_agg(distinct ${expenseCategories.name}, ', ' order by ${expenseCategories.name})
      from ${expenseLines} join ${expenseCategories} on ${eq(expenseCategories.id, expenseLines.categoryId)}
      where ${eq(expenseLines.expenseId, expenses.id)}) end`;
}

/** The London midnight an expense was spent on; when it was added while it has no date. */
export function expenseSpentAtSql() {
  return sql`coalesce(${expenses.spendDate}::timestamp at time zone 'Europe/London', ${expenses.createdAt})`;
}

function kindText(kind: Parameters<typeof kindName>[0]) {
  return sql`${kindName(kind)}::text`;
}
