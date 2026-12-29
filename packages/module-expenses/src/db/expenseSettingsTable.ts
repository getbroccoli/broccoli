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
    /** The company's UK per diem rates in pence; they start at HMRC's. */
    perDiemUk5hMinor: bigint("per_diem_uk_5h_minor", { mode: "bigint" })
      .notNull()
      .default(sql`500`),
    perDiemUk10hMinor: bigint("per_diem_uk_10h_minor", { mode: "bigint" })
      .notNull()
      .default(sql`1000`),
    perDiemUk15hMinor: bigint("per_diem_uk_15h_minor", { mode: "bigint" })
      .notNull()
      .default(sql`2500`),
    perDiemUkLateMinor: bigint("per_diem_uk_late_minor", { mode: "bigint" })
      .notNull()
      .default(sql`1000`),
    /** How much of a place's 24-hour rate each provided meal takes away abroad. */
    perDiemBreakfastPercent: integer("per_diem_breakfast_percent").notNull().default(20),
    perDiemLunchPercent: integer("per_diem_lunch_percent").notNull().default(40),
    perDiemDinnerPercent: integer("per_diem_dinner_percent").notNull().default(40),
    /** The account bank files pay from: all three or none. */
    payFromName: text("pay_from_name"),
    payFromSortCode: text("pay_from_sort_code"),
    payFromAccountNumber: text("pay_from_account_number"),
    /** What Bacs calls the company, for a bank that lets it send its own Standard 18 files. */
    bacsServiceUserNumber: text("bacs_service_user_number"),
    /** Mileage and per diem have no category to take a ledger code from. */
    mileageLedgerCode: text("mileage_ledger_code"),
    perDiemLedgerCode: text("per_diem_ledger_code"),
    /** The Sage 50 tax code of each VAT rate, such as T1. */
    sage50Standard20: text("sage_50_standard_20"),
    sage50Reduced5: text("sage_50_reduced_5"),
    sage50ZeroRated: text("sage_50_zero_rated"),
    sage50NoVat: text("sage_50_no_vat"),
  },
  (table) => [
    check("expense_settings_only", sql`${table.id} = 'only'`),
    check(
      "expense_settings_tolerance_percent",
      sql`${table.foreignRateTolerancePercent} between 0 and 100`,
    ),
    check("expense_settings_receipt_non_negative", sql`${table.receiptRequiredAboveMinor} >= 0`),
    check(
      "expense_settings_per_diem_uk",
      sql`${table.perDiemUk5hMinor} >= 0 and ${table.perDiemUk10hMinor} >= 0 and ${table.perDiemUk15hMinor} >= 0 and ${table.perDiemUkLateMinor} >= 0`,
    ),
    check(
      "expense_settings_per_diem_meals",
      sql`${table.perDiemBreakfastPercent} between 0 and 100 and ${table.perDiemLunchPercent} between 0 and 100 and ${table.perDiemDinnerPercent} between 0 and 100`,
    ),
    check(
      "expense_settings_pay_from",
      sql`num_nulls(${table.payFromName}, ${table.payFromSortCode}, ${table.payFromAccountNumber}) in (0, 3)`,
    ),
    // 3650 is MAX_SPEND_AGE_DAYS. A bound value would be a query parameter, which a check cannot use.
    check("expense_settings_age_range", sql`${table.maxSpendAgeDays} between 0 and 3650`),
  ],
);
