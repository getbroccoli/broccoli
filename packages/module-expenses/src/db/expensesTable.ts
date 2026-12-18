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
    /** The claim it waits in; null while not claimed. */
    claimId: uuid("claim_id").references(() => expenseClaims.id),
    status: text("status", { enum: EXPENSE_STATUSES }).notNull(),
    spendDate: date("spend_date", { mode: "string" }).notNull(),
    merchant: text("merchant").notNull(),
    description: text("description"),
    /** The sum of its lines, kept with them. */
    totalMinor: bigint("total_minor", { mode: "bigint" }).notNull(),
    totalCurrency: text("total_currency").notNull(),
    /** "false" until its first claim, then "true" for good: only its employee reads an unshared one. */
    shared: text("shared", { enum: ["false", "true"] })
      .notNull()
      .default("false"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("expenses_employee_idx").on(table.employeeId),
    index("expenses_claim_idx").on(table.claimId),
    check("expenses_status_known", sql`${table.status} in ('not_claimed', 'submitted')`),
    check("expenses_shared_known", sql`${table.shared} in ('false', 'true')`),
    check(
      "expenses_claim_with_status",
      sql`(${table.status} = 'submitted') = (${table.claimId} is not null)`,
    ),
  ],
);
