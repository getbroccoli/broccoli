import { check, date, integer, pgTable, sql, text, unique, uuid } from "@getbroccoli/sdk/db";

/** Who a mileage rate row prices. Passenger is not a vehicle the journey records. */
export const MILEAGE_RATE_VEHICLES = ["car_or_van", "motorcycle", "bicycle", "passenger"] as const;

export type MileageRateVehicle = (typeof MILEAGE_RATE_VEHICLES)[number];

/**
 * Pence per mile from a date. The latest row with `effective_from` on or before the spend date
 * is the one in force. Company pence start equal to HMRC and settings change only those.
 */
export const expenseMileageRates = pgTable(
  "expense_mileage_rates",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    vehicle: text("vehicle", { enum: MILEAGE_RATE_VEHICLES }).notNull(),
    effectiveFrom: date("effective_from", { mode: "string" }).notNull(),
    hmrcFirst: integer("hmrc_first").notNull(),
    hmrcAbove: integer("hmrc_above").notNull(),
    companyFirst: integer("company_first").notNull(),
    companyAbove: integer("company_above").notNull(),
  },
  (table) => [
    unique("expense_mileage_rates_vehicle_from").on(table.vehicle, table.effectiveFrom),
    check(
      "expense_mileage_rates_vehicle_known",
      sql`${table.vehicle} in ('car_or_van', 'motorcycle', 'bicycle', 'passenger')`,
    ),
    check("expense_mileage_rates_hmrc_first", sql`${table.hmrcFirst} between 0 and 999`),
    check("expense_mileage_rates_hmrc_above", sql`${table.hmrcAbove} between 0 and 999`),
    check("expense_mileage_rates_company_first", sql`${table.companyFirst} between 0 and 999`),
    check("expense_mileage_rates_company_above", sql`${table.companyAbove} between 0 and 999`),
  ],
);
