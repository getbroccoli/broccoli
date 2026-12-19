import { check, pgTable, sql, text, unique, uuid } from "@getbroccoli/sdk/db";

import { expenses } from "./expensesTable";

/** One receipt reading for an expense. Pending until the reading is applied. */
export const expenseReceiptScans = pgTable(
  "expense_receipt_scans",
  {
    expenseId: uuid("expense_id")
      .primaryKey()
      .references(() => expenses.id, { onDelete: "cascade" }),
    attachmentId: uuid("attachment_id").notNull(),
    status: text("status", { enum: ["pending", "read", "failed"] }).notNull(),
  },
  (table) => [
    unique("expense_receipt_scans_attachment_unique").on(table.attachmentId),
    check(
      "expense_receipt_scans_status_known",
      sql`${table.status} in ('pending', 'read', 'failed')`,
    ),
  ],
);
