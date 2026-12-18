import { boolean, check, integer, numeric, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";

import { MILEAGE_VEHICLES } from "../domain";
import { expenses } from "./expensesTable";

/** The journey behind a mileage expense. Deleted with the expense. */
export const expenseMileage = pgTable(
  "expense_mileage",
  {
    expenseId: uuid("expense_id")
      .primaryKey()
      .references(() => expenses.id, { onDelete: "cascade" }),
    origin: text("origin").notNull(),
    destination: text("destination").notNull(),
    returnJourney: boolean("return_journey").notNull(),
    miles: numeric("miles", { precision: 7, scale: 1, mode: "string" }).notNull(),
    vehicle: text("vehicle", { enum: MILEAGE_VEHICLES }).notNull(),
    passengers: integer("passengers").notNull(),
    purpose: text("purpose"),
  },
  (table) => [
    check(
      "expense_mileage_vehicle_known",
      sql`${table.vehicle} in ('car_or_van', 'motorcycle', 'bicycle')`,
    ),
    check("expense_mileage_miles_range", sql`${table.miles} > 0 and ${table.miles} <= 99999.9`),
    check("expense_mileage_passengers_range", sql`${table.passengers} between 0 and 8`),
    check(
      "expense_mileage_passengers_on_car",
      sql`${table.vehicle} = 'car_or_van' or ${table.passengers} = 0`,
    ),
  ],
);
