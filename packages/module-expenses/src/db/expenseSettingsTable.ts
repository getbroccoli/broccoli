import { check, integer, pgTable, sql, text } from "@getbroccoli/sdk/db";

/** The one expenses settings row. The tolerance is a whole percent, 0 to 100. */
export const expenseSettings = pgTable(
  "expense_settings",
  {
    id: text("id").primaryKey(),
    foreignRateTolerancePercent: integer("foreign_rate_tolerance_percent").notNull().default(5),
  },
  (table) => [
    check("expense_settings_only", sql`${table.id} = 'only'`),
    check(
      "expense_settings_tolerance_percent",
      sql`${table.foreignRateTolerancePercent} between 0 and 100`,
    ),
  ],
);
