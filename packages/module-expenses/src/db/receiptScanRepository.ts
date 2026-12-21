import { and, eq, inArray, isNotNull, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import type { ReceiptHighlight } from "@getbroccoli/sdk/files";

import { expenseReceiptScans } from "./expenseReceiptScansTable";

export type ScanStatus = "pending" | "read" | "failed";
export type StoredScan = typeof expenseReceiptScans.$inferSelect;
export interface StoredHighlights {
  expenseId: string;
  attachmentId: string;
  highlights: ReceiptHighlight[];
}

/** The one receipt reading queued for an expense. */
export interface ReceiptScanRepository {
  findByExpense(expenseId: string): Promise<StoredScan | null>;
  findByAttachment(attachmentId: string): Promise<StoredScan | null>;
  /** Expenses among these ids whose reading is still pending. */
  pendingIds(expenseIds: readonly string[]): Promise<Set<string>>;
  /** Replaces any earlier reading for the expense with a pending one. */
  insertPending(expenseId: string, attachmentId: string): Promise<void>;
  /** Marks this attachment's reading. Another attachment on the expense is left alone. */
  setStatus(attachmentId: string, status: ScanStatus): Promise<void>;
  /** Marks this attachment read, keeping where each field sits on the receipt. */
  setRead(attachmentId: string, highlights: readonly ReceiptHighlight[]): Promise<void>;
  /** The read highlights of these expenses' receipts. */
  highlightsOf(expenseIds: readonly string[]): Promise<StoredHighlights[]>;
  delete(expenseId: string): Promise<void>;
}

export function receiptScanRepository(db: Orm | Tx): ReceiptScanRepository {
  const orm = () => ormOf(db);
  return {
    async findByExpense(expenseId) {
      const [row] = await orm()
        .select()
        .from(expenseReceiptScans)
        .where(eq(expenseReceiptScans.expenseId, expenseId));
      return row ?? null;
    },
    async findByAttachment(attachmentId) {
      const [row] = await orm()
        .select()
        .from(expenseReceiptScans)
        .where(eq(expenseReceiptScans.attachmentId, attachmentId));
      return row ?? null;
    },
    async pendingIds(expenseIds) {
      if (expenseIds.length === 0) return new Set();
      const rows = await orm()
        .select({ expenseId: expenseReceiptScans.expenseId })
        .from(expenseReceiptScans)
        .where(
          and(
            inArray(expenseReceiptScans.expenseId, [...expenseIds]),
            eq(expenseReceiptScans.status, "pending"),
          ),
        );
      return new Set(rows.map(({ expenseId }) => expenseId));
    },
    async insertPending(expenseId, attachmentId) {
      await orm().delete(expenseReceiptScans).where(eq(expenseReceiptScans.expenseId, expenseId));
      await orm()
        .insert(expenseReceiptScans)
        .values({ expenseId, attachmentId, status: "pending" });
    },
    async setStatus(attachmentId, status) {
      await orm()
        .update(expenseReceiptScans)
        .set({ status })
        .where(eq(expenseReceiptScans.attachmentId, attachmentId));
    },
    async setRead(attachmentId, highlights) {
      await orm()
        .update(expenseReceiptScans)
        .set({ status: "read", highlights: highlights.length > 0 ? [...highlights] : null })
        .where(eq(expenseReceiptScans.attachmentId, attachmentId));
    },
    async highlightsOf(expenseIds) {
      if (expenseIds.length === 0) return [];
      const rows = await orm()
        .select({
          expenseId: expenseReceiptScans.expenseId,
          attachmentId: expenseReceiptScans.attachmentId,
          highlights: expenseReceiptScans.highlights,
        })
        .from(expenseReceiptScans)
        .where(
          and(
            inArray(expenseReceiptScans.expenseId, [...expenseIds]),
            eq(expenseReceiptScans.status, "read"),
            isNotNull(expenseReceiptScans.highlights),
          ),
        );
      return rows.map((row) => ({ ...row, highlights: row.highlights ?? [] }));
    },
    async delete(expenseId) {
      await orm().delete(expenseReceiptScans).where(eq(expenseReceiptScans.expenseId, expenseId));
    },
  };
}
