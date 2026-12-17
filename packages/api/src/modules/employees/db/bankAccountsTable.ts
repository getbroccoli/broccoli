import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { employees } from "./employeesTable";

/** A person's UK bank details, one row per person, changed in place; removing them deletes the row. */
export const bankAccounts = pgTable(
  "bank_accounts",
  {
    employeeId: uuid("employee_id")
      .primaryKey()
      .references(() => employees.id, { onDelete: "cascade" }),
    accountName: text("account_name").notNull(),
    /** Six digits, without dashes. */
    sortCode: text("sort_code").notNull(),
    /** Eight digits. */
    accountNumber: text("account_number").notNull(),
    /** A building society's reference beside the account number; null for most accounts. */
    rollNumber: text("roll_number"),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull(),
    /** Null when the changer had no employee, or has been deleted since. */
    changedByEmployeeId: uuid("changed_by_employee_id").references(() => employees.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    // Deleting a person clears their changes here, so the lookup needs an index.
    index("bank_accounts_changed_by_employee_id_idx").on(table.changedByEmployeeId),
    check("bank_accounts_sort_code_six_digits", sql`${table.sortCode} ~ '^[0-9]{6}$'`),
    check("bank_accounts_account_number_eight_digits", sql`${table.accountNumber} ~ '^[0-9]{8}$'`),
    check(
      "bank_accounts_account_name_length",
      sql`char_length(${table.accountName}) between 1 and 140`,
    ),
    check(
      "bank_accounts_roll_number_length",
      sql`${table.rollNumber} is null or char_length(${table.rollNumber}) between 1 and 18`,
    ),
  ],
);
