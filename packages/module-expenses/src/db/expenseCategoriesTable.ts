import { boolean, pgTable, sql, text, uniqueIndex, uuid } from "@getbroccoli/sdk/db";

/** Where an expense line's money went, such as Meals: the seeded UK list or the company's own. */
export const expenseCategories = pgTable(
  "expense_categories",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    name: text("name").notNull(),
    /** The company's account code for exports; free text, never checked. */
    ledgerCode: text("ledger_code"),
    /** Whether employees can pick it; a used category is retired this way, never deleted. */
    active: boolean("active").notNull().default(true),
  },
  // "Meals" and " meals" are one category.
  (table) => [uniqueIndex("expense_categories_name_unique").on(sql`lower(btrim(${table.name}))`)],
);
