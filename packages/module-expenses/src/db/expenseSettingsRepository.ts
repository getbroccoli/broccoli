import { eq, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { expenseSettings } from "./expenseSettingsTable";

/** The single expenses settings row. */
export interface ExpenseSettingsRepository {
  read(): Promise<{ foreignRateTolerancePercent: number }>;
  update(foreignRateTolerancePercent: number): Promise<void>;
}

export function expenseSettingsRepository(db: Orm | Tx): ExpenseSettingsRepository {
  const orm = () => ormOf(db);
  return {
    async read() {
      const [row] = await orm()
        .select()
        .from(expenseSettings)
        .where(eq(expenseSettings.id, "only"));
      if (!row) throw new Error("Expense settings are missing");
      return { foreignRateTolerancePercent: row.foreignRateTolerancePercent };
    },
    async update(foreignRateTolerancePercent) {
      await orm()
        .update(expenseSettings)
        .set({ foreignRateTolerancePercent })
        .where(eq(expenseSettings.id, "only"));
    },
  };
}
