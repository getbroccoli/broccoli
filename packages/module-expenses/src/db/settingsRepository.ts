import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import {
  DEFAULT_MAX_SPEND_AGE_DAYS,
  DEFAULT_RECEIPT_REQUIRED_ABOVE_MINOR,
  expenseSettings,
} from "./expenseSettingsTable";

/** The company's expense options. Missing row means the defaults. */
export interface StoredExpenseSettings {
  vatRegistered: boolean;
  receiptRequiredAboveMinor: bigint;
  maxSpendAgeDays: number;
}

/** The company's per diem rates in the UK and the meal percents abroad. */
export interface StoredPerDiemSettings {
  ukFiveHourMinor: bigint;
  ukTenHourMinor: bigint;
  ukFifteenHourMinor: bigint;
  ukLateMinor: bigint;
  breakfastPercent: number;
  lunchPercent: number;
  dinnerPercent: number;
}

/** What export formats need to know about the company. Null means nobody has set it. */
export interface StoredExportSettings {
  payFromName: string | null;
  payFromSortCode: string | null;
  payFromAccountNumber: string | null;
  bacsServiceUserNumber: string | null;
  mileageLedgerCode: string | null;
  perDiemLedgerCode: string | null;
  sage50Standard20: string | null;
  sage50Reduced5: string | null;
  sage50ZeroRated: string | null;
  sage50NoVat: string | null;
}

export interface SettingsRepository {
  /** The saved options, or the defaults when nobody has saved any. */
  read(): Promise<StoredExpenseSettings>;
  /** Replaces the one row. */
  update(settings: StoredExpenseSettings): Promise<StoredExpenseSettings>;
  readPerDiem(): Promise<StoredPerDiemSettings>;
  updatePerDiem(settings: StoredPerDiemSettings): Promise<StoredPerDiemSettings>;
  readExports(): Promise<StoredExportSettings>;
  /** Sets the named export settings and keeps the others. */
  updateExports(changes: Partial<StoredExportSettings>): Promise<StoredExportSettings>;
}

const DEFAULTS: StoredExpenseSettings = {
  vatRegistered: true,
  receiptRequiredAboveMinor: DEFAULT_RECEIPT_REQUIRED_ABOVE_MINOR,
  maxSpendAgeDays: DEFAULT_MAX_SPEND_AGE_DAYS,
};

export function settingsRepository(db: Orm | Tx): SettingsRepository {
  const orm = () => ormOf(db);
  return {
    async read() {
      const [row] = await orm().select().from(expenseSettings);
      return row ? settingsOf(row) : DEFAULTS;
    },
    async update(settings) {
      const [row] = await orm()
        .insert(expenseSettings)
        .values({ id: "only", ...settings })
        .onConflictDoUpdate({ target: expenseSettings.id, set: settings })
        .returning();
      return settingsOf(row!);
    },
    async readPerDiem() {
      const [row] = await orm().select().from(expenseSettings);
      return row ? perDiemOf(row) : PER_DIEM_DEFAULTS;
    },
    async updatePerDiem(settings) {
      const columns = perDiemColumns(settings);
      const [row] = await orm()
        .insert(expenseSettings)
        .values({ id: "only", ...columns })
        .onConflictDoUpdate({ target: expenseSettings.id, set: columns })
        .returning();
      return perDiemOf(row!);
    },
    async readExports() {
      const [row] = await orm().select(EXPORT_COLUMNS).from(expenseSettings);
      return row ?? NO_EXPORT_SETTINGS;
    },
    async updateExports(changes) {
      const [row] = await orm()
        .insert(expenseSettings)
        .values({ id: "only", ...changes })
        .onConflictDoUpdate({ target: expenseSettings.id, set: { id: "only", ...changes } })
        .returning(EXPORT_COLUMNS);
      return row!;
    },
  };
}

const EXPORT_COLUMNS = {
  payFromName: expenseSettings.payFromName,
  payFromSortCode: expenseSettings.payFromSortCode,
  payFromAccountNumber: expenseSettings.payFromAccountNumber,
  bacsServiceUserNumber: expenseSettings.bacsServiceUserNumber,
  mileageLedgerCode: expenseSettings.mileageLedgerCode,
  perDiemLedgerCode: expenseSettings.perDiemLedgerCode,
  sage50Standard20: expenseSettings.sage50Standard20,
  sage50Reduced5: expenseSettings.sage50Reduced5,
  sage50ZeroRated: expenseSettings.sage50ZeroRated,
  sage50NoVat: expenseSettings.sage50NoVat,
};

const NO_EXPORT_SETTINGS: StoredExportSettings = {
  payFromName: null,
  payFromSortCode: null,
  payFromAccountNumber: null,
  bacsServiceUserNumber: null,
  mileageLedgerCode: null,
  perDiemLedgerCode: null,
  sage50Standard20: null,
  sage50Reduced5: null,
  sage50ZeroRated: null,
  sage50NoVat: null,
};

const PER_DIEM_DEFAULTS: StoredPerDiemSettings = {
  ukFiveHourMinor: 500n,
  ukTenHourMinor: 1000n,
  ukFifteenHourMinor: 2500n,
  ukLateMinor: 1000n,
  breakfastPercent: 20,
  lunchPercent: 40,
  dinnerPercent: 40,
};

function perDiemOf(row: typeof expenseSettings.$inferSelect): StoredPerDiemSettings {
  return {
    ukFiveHourMinor: row.perDiemUk5hMinor,
    ukTenHourMinor: row.perDiemUk10hMinor,
    ukFifteenHourMinor: row.perDiemUk15hMinor,
    ukLateMinor: row.perDiemUkLateMinor,
    breakfastPercent: row.perDiemBreakfastPercent,
    lunchPercent: row.perDiemLunchPercent,
    dinnerPercent: row.perDiemDinnerPercent,
  };
}

function perDiemColumns(settings: StoredPerDiemSettings) {
  return {
    perDiemUk5hMinor: settings.ukFiveHourMinor,
    perDiemUk10hMinor: settings.ukTenHourMinor,
    perDiemUk15hMinor: settings.ukFifteenHourMinor,
    perDiemUkLateMinor: settings.ukLateMinor,
    perDiemBreakfastPercent: settings.breakfastPercent,
    perDiemLunchPercent: settings.lunchPercent,
    perDiemDinnerPercent: settings.dinnerPercent,
  };
}

function settingsOf(row: typeof expenseSettings.$inferSelect): StoredExpenseSettings {
  return {
    vatRegistered: row.vatRegistered,
    receiptRequiredAboveMinor: row.receiptRequiredAboveMinor,
    maxSpendAgeDays: row.maxSpendAgeDays,
  };
}
