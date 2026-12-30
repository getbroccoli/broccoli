import { check, jsonb, pgTable, sql, text, unique, uuid } from "@getbroccoli/sdk/db";
import type { ReceiptHighlight } from "@getbroccoli/sdk/files";

import type { ItemBox } from "../domain";

import { expenses } from "./expensesTable";

export type StoredHighlight = ReceiptHighlight | ItemBox;

/** One receipt reading for an expense. Pending until the reading is applied. */
export const expenseReceiptScans = pgTable(
  "expense_receipt_scans",
  {
    expenseId: uuid("expense_id")
      .primaryKey()
      .references(() => expenses.id, { onDelete: "cascade" }),
    attachmentId: uuid("attachment_id").notNull(),
    status: text("status", { enum: ["pending", "read", "failed"] }).notNull(),
    /** Where the reading found each field and item on the receipt; null when it found none. */
    highlights: jsonb("highlights").$type<StoredHighlight[]>(),
  },
  (table) => [
    unique("expense_receipt_scans_attachment_unique").on(table.attachmentId),
    check(
      "expense_receipt_scans_status_known",
      sql`${table.status} in ('pending', 'read', 'failed')`,
    ),
  ],
);
