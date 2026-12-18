import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  sql,
  text,
  unique,
  uuid,
} from "@getbroccoli/sdk/db";

import { VAT_RATES } from "../domain";
import { expenseCategories } from "./expenseCategoriesTable";
import { expenses } from "./expensesTable";

/** An expense's lines, an embedded record: read, changed and deleted only with their expense. */
export const expenseLines = pgTable(
  "expense_lines",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    /** From 1, in the order the person entered them. */
    position: integer("position").notNull(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => expenseCategories.id),
    description: text("description"),
    /** Gross, in the expense's currency. */
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    vatRate: text("vat_rate", { enum: VAT_RATES }).notNull(),
    vatMinor: bigint("vat_minor", { mode: "bigint" }).notNull(),
  },
  (table) => [
    unique("expense_lines_position_unique").on(table.expenseId, table.position),
    index("expense_lines_category_idx").on(table.categoryId),
    check(
      "expense_lines_vat_rate_known",
      sql`${table.vatRate} in ('standard_20', 'reduced_5', 'zero_rated', 'no_vat')`,
    ),
    check("expense_lines_amount_positive", sql`${table.amountMinor} > 0`),
  ],
);
