import {
  bigint,
  check,
  date,
  index,
  pgTable,
  sql,
  text,
  timestamp,
  uuid,
} from "@getbroccoli/sdk/db";

import { CLAIM_STATUSES, PAYMENT_METHODS } from "./statuses";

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
    /** What its expenses pay together, after any limit, when submitted. */
    submittedTotalMinor: bigint("submitted_total_minor", { mode: "bigint" }).notNull(),
    /** What gets paid: the submitted total, then of the approved expenses once decided. */
    totalMinor: bigint("total_minor", { mode: "bigint" }).notNull(),
    totalCurrency: text("total_currency").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
    /** The day Finance marked it paid; set only while paid. */
    paidOn: date("paid_on", { mode: "string" }),
    paymentMethod: text("payment_method", { enum: PAYMENT_METHODS }),
    paymentReference: text("payment_reference"),
    /** Sort code and the last four digits, for a bank transfer; never the full number. */
    paidTo: text("paid_to"),
    /** The Mark paid action, shared by every claim it paid, so one email lists them. */
    paymentBatchId: uuid("payment_batch_id"),
  },
  (table) => [
    index("expense_claims_employee_idx").on(table.employeeId),
    index("expense_claims_batch_idx").on(table.paymentBatchId),
    check(
      "expense_claims_status_known",
      sql`${table.status} in ('submitted', 'withdrawn', 'to_pay', 'closed', 'paid')`,
    ),
    check(
      "expense_claims_payment",
      sql`(${table.status} = 'paid') = (${table.paidOn} is not null and ${table.paymentMethod} is not null) and (${table.status} = 'paid' or (${table.paymentReference} is null and ${table.paidTo} is null and ${table.paymentBatchId} is null)) and (${table.paymentMethod} is distinct from 'bank_transfer' or ${table.paidTo} is not null)`,
    ),
  ],
);
