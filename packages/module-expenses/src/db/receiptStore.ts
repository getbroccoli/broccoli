import { eq, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import type { ExpenseLineWrite } from "./expenseFields";
import type { StoredExpense } from "./expenseRepository";
import { expenseLines } from "./expenseLinesTable";
import { expenses } from "./expensesTable";

/** Columns a receipt reading or a removed file may change. Absent keys stay as stored. */
export type ReceiptColumnPatch = Partial<{
  merchant: string | null;
  description: string | null;
  spendDate: string | null;
  totalMinor: bigint | null;
  filledFromReceipt: string[];
  receiptTotalMinor: bigint | null;
  receiptTotalCurrency: string | null;
  foreignCurrency: string | null;
  foreignTotalMinor: bigint | null;
  foreignRate: string | null;
  foreignSource: StoredExpense["foreignSource"];
  foreignRateDate: string | null;
  foreignFlag: StoredExpense["foreignFlag"];
}>;

/** Drafts and the columns a receipt reading writes, beside the expense repository. */
export interface ReceiptStore {
  /** An empty unshared receipt: no merchant, date, total or lines. */
  insertDraft(employeeId: string, currency: string): Promise<StoredExpense>;
  /** The marks an edit kept. Does not touch the lines or the receipt total. */
  setMarks(id: string, marks: readonly string[]): Promise<void>;
  /** Writes the columns a reading filled, and any lines. */
  writeFilled(
    id: string,
    patch: ReceiptColumnPatch,
    lines: readonly ExpenseLineWrite[],
  ): Promise<void>;
  /** Blanks marked fields after the scanned file is removed. */
  clearFilled(id: string, patch: ReceiptColumnPatch, deleteLines: boolean): Promise<void>;
}

export function receiptStore(db: Orm | Tx): ReceiptStore {
  const orm = () => ormOf(db);
  const update = (id: string, patch: ReceiptColumnPatch) =>
    orm().update(expenses).set(patch).where(eq(expenses.id, id));
  return {
    async insertDraft(employeeId, currency) {
      const [row] = await orm()
        .insert(expenses)
        .values({ employeeId, status: "not_claimed", kind: "receipt", totalCurrency: currency })
        .returning();
      return row!;
    },
    async setMarks(id, marks) {
      await update(id, { filledFromReceipt: [...marks] });
    },
    async writeFilled(id, patch, lines) {
      if (Object.keys(patch).length > 0) await update(id, patch);
      if (lines.length === 0) return;
      await orm()
        .insert(expenseLines)
        .values(lines.map((line) => ({ ...line, expenseId: id })));
    },
    async clearFilled(id, patch, deleteLines) {
      await update(id, patch);
      if (deleteLines) await orm().delete(expenseLines).where(eq(expenseLines.expenseId, id));
    },
  };
}
