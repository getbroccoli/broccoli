import { check, pgTable, sql, text, timestamp, uuid } from "@getbroccoli/sdk/db";

import { expensePerDiemRates } from "./expensePerDiemRatesTable";
import { expenses } from "./expensesTable";

/** The trip behind a per diem expense. Deleted with the expense. */
export const expensePerDiem = pgTable(
  "expense_per_diem",
  {
    expenseId: uuid("expense_id")
      .primaryKey()
      .references(() => expenses.id, { onDelete: "cascade" }),
    /** Local wall-clock times, as the person typed them. */
    leaveAt: timestamp("leave_at", { mode: "string" }).notNull(),
    returnAt: timestamp("return_at", { mode: "string" }).notNull(),
    /** Where the trip goes; null for the United Kingdom. */
    placeId: uuid("place_id").references(() => expensePerDiemRates.id),
    /** Meals provided on every period unless a line says otherwise. */
    meals: text("meals").array().notNull(),
  },
  (table) => [
    check("expense_per_diem_return_after_leave", sql`${table.returnAt} > ${table.leaveAt}`),
    check(
      "expense_per_diem_meals_known",
      sql`${table.meals} <@ ARRAY['breakfast', 'lunch', 'dinner']::text[]`,
    ),
  ],
);
