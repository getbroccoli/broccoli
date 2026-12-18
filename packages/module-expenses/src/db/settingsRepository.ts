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

export interface SettingsRepository {
  /** The saved options, or the defaults when nobody has saved any. */
  read(): Promise<StoredExpenseSettings>;
  /** Replaces the one row. */
  update(settings: StoredExpenseSettings): Promise<StoredExpenseSettings>;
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
  };
}

function settingsOf(row: typeof expenseSettings.$inferSelect): StoredExpenseSettings {
  return {
    vatRegistered: row.vatRegistered,
    receiptRequiredAboveMinor: row.receiptRequiredAboveMinor,
    maxSpendAgeDays: row.maxSpendAgeDays,
  };
}
