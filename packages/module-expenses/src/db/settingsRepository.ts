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

export interface SettingsRepository {
  /** The saved options, or the defaults when nobody has saved any. */
  read(): Promise<StoredExpenseSettings>;
  /** Replaces the one row. */
  update(settings: StoredExpenseSettings): Promise<StoredExpenseSettings>;
  readPerDiem(): Promise<StoredPerDiemSettings>;
  updatePerDiem(settings: StoredPerDiemSettings): Promise<StoredPerDiemSettings>;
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
  };
}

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
