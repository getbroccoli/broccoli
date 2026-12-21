import { bigint, char, check, pgTable, sql, text, unique, uuid } from "@getbroccoli/sdk/db";

/**
 * Day rates abroad, one row per place, in the place's currency. Seeded from HMRC's overseas scale
 * rates; company columns start equal to HMRC's and settings change only those.
 */
export const expensePerDiemRates = pgTable(
  "expense_per_diem_rates",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    country: text("country").notNull(),
    /** Empty when one rate covers the whole country. */
    city: text("city"),
    currency: char("currency", { length: 3 }).notNull(),
    hmrcOver5hMinor: bigint("hmrc_over5h_minor", { mode: "bigint" }).notNull(),
    hmrcOver10hMinor: bigint("hmrc_over10h_minor", { mode: "bigint" }).notNull(),
    hmrcFullDayMinor: bigint("hmrc_full_day_minor", { mode: "bigint" }).notNull(),
    companyOver5hMinor: bigint("company_over5h_minor", { mode: "bigint" }).notNull(),
    companyOver10hMinor: bigint("company_over10h_minor", { mode: "bigint" }).notNull(),
    companyFullDayMinor: bigint("company_full_day_minor", { mode: "bigint" }).notNull(),
  },
  (table) => [
    unique("expense_per_diem_rates_place").on(table.country, table.city).nullsNotDistinct(),
    check(
      "expense_per_diem_rates_non_negative",
      sql`${table.hmrcOver5hMinor} >= 0 and ${table.hmrcOver10hMinor} >= 0 and ${table.hmrcFullDayMinor} >= 0
        and ${table.companyOver5hMinor} >= 0 and ${table.companyOver10hMinor} >= 0 and ${table.companyFullDayMinor} >= 0`,
    ),
  ],
);
