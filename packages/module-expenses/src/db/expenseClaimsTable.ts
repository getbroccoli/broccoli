import { bigint, check, index, pgTable, sql, text, timestamp, uuid } from "@getbroccoli/sdk/db";

import { CLAIM_STATUSES } from "./statuses";

/**
 * Expenses a person sent together to be paid back. Never deleted: a withdrawn claim stays with
 * the total it had. The migration adds the foreign key to employees, which another module owns.
 */
export const expenseClaims = pgTable(
  "expense_claims",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    employeeId: uuid("employee_id").notNull(),
    /** Optional; screens show the dates of its expenses without one. */
    title: text("title"),
    status: text("status", { enum: CLAIM_STATUSES }).notNull(),
    /** The sum of its expenses' totals when submitted. */
    submittedTotalMinor: bigint("submitted_total_minor", { mode: "bigint" }).notNull(),
    /** What gets paid: the submitted total, then of the approved expenses once decided. */
    totalMinor: bigint("total_minor", { mode: "bigint" }).notNull(),
    totalCurrency: text("total_currency").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("expense_claims_employee_idx").on(table.employeeId),
    check(
      "expense_claims_status_known",
      sql`${table.status} in ('submitted', 'withdrawn', 'to_pay', 'closed')`,
    ),
  ],
);
