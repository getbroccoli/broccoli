import { bigint, boolean, check, integer, pgTable, sql, text } from "@getbroccoli/sdk/db";

/** Ten years. A longer claim window is a mistake in the setting, not a spend someone can justify. */
export const MAX_SPEND_AGE_DAYS = 3650;

/** Until an admin changes it, a receipt is required for any spend above £0. */
export const DEFAULT_RECEIPT_REQUIRED_ABOVE_MINOR = 0n;

/** Until an admin changes it, a spend older than this cannot be claimed. */
export const DEFAULT_MAX_SPEND_AGE_DAYS = 90;

/**
 * The one expenses settings row, id `only`. Foreign tolerance landed first; the claim checks
 * share that row.
 */
export const expenseSettings = pgTable(
  "expense_settings",
  {
    id: text("id").primaryKey(),
    foreignRateTolerancePercent: integer("foreign_rate_tolerance_percent").notNull().default(5),
    vatRegistered: boolean("vat_registered").notNull().default(true),
    receiptRequiredAboveMinor: bigint("receipt_required_above_minor", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    maxSpendAgeDays: integer("max_spend_age_days").notNull().default(DEFAULT_MAX_SPEND_AGE_DAYS),
  },
  (table) => [
    check("expense_settings_only", sql`${table.id} = 'only'`),
    check(
      "expense_settings_tolerance_percent",
      sql`${table.foreignRateTolerancePercent} between 0 and 100`,
    ),
    check("expense_settings_receipt_non_negative", sql`${table.receiptRequiredAboveMinor} >= 0`),
    // 3650 is MAX_SPEND_AGE_DAYS. A bound value would be a query parameter, which a check cannot use.
    check("expense_settings_age_range", sql`${table.maxSpendAgeDays} between 0 and 3650`),
  ],
);
