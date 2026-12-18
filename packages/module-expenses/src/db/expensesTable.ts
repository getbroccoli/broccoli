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

import { expenseClaims } from "./expenseClaimsTable";
import { EXPENSE_STATUSES } from "./statuses";

/**
 * One thing a person paid for, with its lines in `expense_lines`. The migration adds the foreign
 * key to employees, which another module owns.
 */
export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    employeeId: uuid("employee_id").notNull(),
    /** The claim it waits or was approved in; null while not claimed and once rejected. */
    claimId: uuid("claim_id").references(() => expenseClaims.id),
    status: text("status", { enum: EXPENSE_STATUSES }).notNull(),
    /** A receipt has a merchant; a mileage journey does not. */
    kind: text("kind", { enum: ["receipt", "mileage"] })
      .notNull()
      .default("receipt"),
    spendDate: date("spend_date", { mode: "string" }).notNull(),
    merchant: text("merchant"),
    description: text("description"),
    /** The sum of its lines, kept with them. */
    totalMinor: bigint("total_minor", { mode: "bigint" }).notNull(),
    totalCurrency: text("total_currency").notNull(),
    /** "false" until its first claim, then "true" for good: only its employee reads an unshared one. */
    shared: text("shared", { enum: ["false", "true"] })
      .notNull()
      .default("false"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** When its claim's approver decided it; null until then and once claimed again. */
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedByEmployeeId: uuid("decided_by_employee_id"),
    /** The approver's reason for a rejection. */
    decisionComment: text("decision_comment"),
    /** The claim it was rejected out of, until it is claimed again. */
    rejectedFromClaimId: uuid("rejected_from_claim_id").references(() => expenseClaims.id),
  },
  (table) => [
    index("expenses_employee_idx").on(table.employeeId),
    index("expenses_claim_idx").on(table.claimId),
    index("expenses_rejected_from_claim_idx").on(table.rejectedFromClaimId),
    check(
      "expenses_status_known",
      sql`${table.status} in ('not_claimed', 'submitted', 'approved', 'rejected')`,
    ),
    check("expenses_kind_known", sql`${table.kind} in ('receipt', 'mileage')`),
    check(
      "expenses_receipt_has_merchant",
      sql`(${table.kind} = 'receipt') = (${table.merchant} is not null)`,
    ),
    check("expenses_shared_known", sql`${table.shared} in ('false', 'true')`),
    check(
      "expenses_claim_with_status",
      sql`(${table.status} in ('submitted', 'approved')) = (${table.claimId} is not null)`,
    ),
    check(
      "expenses_rejected_from_claim",
      sql`(${table.status} = 'rejected') = (${table.rejectedFromClaimId} is not null)`,
    ),
  ],
);
