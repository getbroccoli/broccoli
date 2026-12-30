import {
  bigint,
  char,
  check,
  index,
  integer,
  numeric,
  pgTable,
  sql,
  text,
  unique,
  uuid,
} from "@getbroccoli/sdk/db";

import { VAT_RATES } from "../domain";
import { expenseCategories } from "./expenseCategoriesTable";
import { expensePerDiemRates } from "./expensePerDiemRatesTable";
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
    /** Set on a receipt line once a category is chosen. Empty until then. A mileage line carries miles instead. */
    categoryId: uuid("category_id").references(() => expenseCategories.id),
    description: text("description"),
    /** Gross, in the expense's currency. Null only on a foreign receipt line that waits for a rate. */
    amountMinor: bigint("amount_minor", { mode: "bigint" }),
    /** What the claim pays when the category's limit cut this line. Null pays the full amount. */
    paysMinor: bigint("pays_minor", { mode: "bigint" }),
    vatRate: text("vat_rate", { enum: VAT_RATES }).notNull(),
    vatMinor: bigint("vat_minor", { mode: "bigint" }).notNull(),
    /** Set on a mileage line, with its rate. One decimal. */
    miles: numeric("miles", { precision: 7, scale: 1, mode: "string" }),
    ratePence: integer("rate_pence"),
    taxableMinor: bigint("taxable_minor", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    /** Set on a per diem line: the meals provided in its period. */
    meals: text("meals").array(),
    /** The place abroad a per diem line prices; null on a UK one and on every other line. */
    perDiemPlaceId: uuid("per_diem_place_id").references(() => expensePerDiemRates.id),
    /** The amount as typed, when the expense was paid in another currency. */
    originalMinor: bigint("original_minor", { mode: "bigint" }),
    originalCurrency: char("original_currency", { length: 3 }),
  },
  (table) => [
    unique("expense_lines_position_unique").on(table.expenseId, table.position),
    index("expense_lines_category_idx").on(table.categoryId),
    check(
      "expense_lines_vat_rate_known",
      sql`${table.vatRate} in ('standard_20', 'reduced_5', 'zero_rated', 'no_vat')`,
    ),
    // A per diem period under 5 hours pays nothing but stays on the trip.
    check(
      "expense_lines_amount_positive",
      sql`${table.amountMinor} > 0 or (${table.meals} is not null and ${table.amountMinor} = 0)`,
    ),
    check(
      "expense_lines_pays_less",
      sql`${table.paysMinor} >= 0 and ${table.paysMinor} < ${table.amountMinor}`,
    ),
    check(
      "expense_lines_one_shape",
      sql`(${table.miles} is null and ${table.ratePence} is null and ${table.meals} is null) or (${table.categoryId} is null and ${table.miles} is not null and ${table.ratePence} is not null and ${table.meals} is null) or (${table.categoryId} is null and ${table.miles} is null and ${table.ratePence} is null and ${table.meals} is not null)`,
    ),
    check(
      "expense_lines_per_diem",
      sql`(${table.perDiemPlaceId} is null or ${table.meals} is not null) and (${table.meals} is null or (${table.vatRate} = 'no_vat' and ${table.vatMinor} = 0 and ${table.meals} <@ ARRAY['breakfast', 'lunch', 'dinner']::text[]))`,
    ),
    check(
      "expense_lines_mileage_vat",
      sql`${table.miles} is null or (${table.vatRate} = 'no_vat' and ${table.vatMinor} = 0)`,
    ),
    check(
      "expense_lines_original_pair",
      sql`(${table.originalMinor} is null) = (${table.originalCurrency} is null)`,
    ),
    // Every part is true or false, never null: a check that gives null lets the row in.
    check(
      "expense_lines_amount_or_original",
      sql`${table.amountMinor} is not null or (${table.originalMinor} is not null and ${table.originalMinor} > 0 and ${table.originalCurrency} is not null and ${table.paysMinor} is null and ${table.miles} is null and ${table.meals} is null and ${table.vatMinor} = 0 and ${table.taxableMinor} = 0)`,
    ),
  ],
);
