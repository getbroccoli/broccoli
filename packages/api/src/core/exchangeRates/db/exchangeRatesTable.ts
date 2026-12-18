import { sql } from "drizzle-orm";
import { char, check, date, numeric, pgTable, primaryKey } from "drizzle-orm/pg-core";

/** One European Central Bank rate: units of `currency` for one euro on `date`. Euro has no row. */
export const exchangeRates = pgTable(
  "exchange_rates",
  {
    currency: char("currency", { length: 3 }).notNull(),
    date: date("date", { mode: "string" }).notNull(),
    perEur: numeric("per_eur", { precision: 20, scale: 10, mode: "string" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.currency, table.date] }),
    check("exchange_rates_per_eur_positive", sql`${table.perEur} > 0`),
    check("exchange_rates_not_euro", sql`${table.currency} <> 'EUR'`),
  ],
);
