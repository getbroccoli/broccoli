import {
  bigint,
  char,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  sql,
  text,
  timestamp,
  uuid,
} from "@getbroccoli/sdk/db";

import { expenseClaims } from "./expenseClaimsTable";
import { EXPENSE_STATUSES } from "./statuses";

/** What an expense records: a receipt, a mileage journey or a per diem trip. */
export const EXPENSE_KINDS = ["receipt", "mileage", "per_diem"] as const;

export type ExpenseKind = (typeof EXPENSE_KINDS)[number];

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
    /** A receipt may start empty; a mileage journey and a per diem trip have no merchant. */
    kind: text("kind", { enum: EXPENSE_KINDS }).notNull().default("receipt"),
    /** Empty until a receipt is filled or typed. A claimed expense always has one. */
    spendDate: date("spend_date", { mode: "string" }),
    merchant: text("merchant"),
    description: text("description"),
    /** How many people it covers, for a category limit per person. */
    people: integer("people").notNull().default(1),
    /** The sum of its lines, kept with them. Empty on a receipt that is not filled yet. */
    totalMinor: bigint("total_minor", { mode: "bigint" }),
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
    /** Set together when the receipt was paid in another currency. The paid total stays `total_minor`. */
    foreignCurrency: char("foreign_currency", { length: 3 }),
    foreignTotalMinor: bigint("foreign_total_minor", { mode: "bigint" }),
    foreignRate: numeric("foreign_rate", { precision: 20, scale: 10, mode: "string" }),
    foreignSource: text("foreign_source", {
      enum: ["ecb_daily", "entered_rate", "card_statement"],
    }),
    foreignRateDate: date("foreign_rate_date", { mode: "string" }),
    foreignFlag: text("foreign_flag", { enum: ["differs_from_reference"] }),
    /** Fields the last receipt reading wrote. The person dropping one removes its mark. */
    filledFromReceipt: text("filled_from_receipt")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    /** The total printed on the receipt, kept so a later edit can show they differ. */
    receiptTotalMinor: bigint("receipt_total_minor", { mode: "bigint" }),
    receiptTotalCurrency: char("receipt_total_currency", { length: 3 }),
  },
  (table) => [
    index("expenses_employee_idx").on(table.employeeId),
    index("expenses_claim_idx").on(table.claimId),
    index("expenses_rejected_from_claim_idx").on(table.rejectedFromClaimId),
    check(
      "expenses_status_known",
      sql`${table.status} in ('not_claimed', 'submitted', 'approved', 'rejected')`,
    ),
    check("expenses_people_range", sql`${table.people} between 1 and 1000`),
    check("expenses_kind_known", sql`${table.kind} in ('receipt', 'mileage', 'per_diem')`),
    check(
      "expenses_receipt_has_merchant",
      sql`${table.kind} = 'receipt' or ${table.merchant} is null`,
    ),
    check(
      "expenses_claimed_complete",
      sql`${table.status} not in ('submitted', 'approved') or (
        ${table.spendDate} is not null and ${table.totalMinor} is not null
        and (${table.kind} <> 'receipt' or ${table.merchant} is not null)
      )`,
    ),
    check(
      "expenses_filled_from_receipt",
      sql`${table.filledFromReceipt} <@ ARRAY['merchant', 'spend_date', 'total', 'vat', 'category', 'currency', 'description']::text[]`,
    ),
    check(
      "expenses_receipt_total_pair",
      sql`(${table.receiptTotalMinor} is null) = (${table.receiptTotalCurrency} is null)`,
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
    ...foreignChecks(table),
  ],
);

type ForeignColumns = {
  foreignCurrency: unknown;
  foreignTotalMinor: unknown;
  foreignRate: unknown;
  foreignSource: unknown;
  foreignRateDate: unknown;
  foreignFlag: unknown;
  totalCurrency: unknown;
};

/** The foreign columns are all empty or all set, and a set rate is a positive cross rate. */
function foreignChecks(table: ForeignColumns) {
  return [
    check(
      "expenses_foreign_complete",
      sql`(
        ${table.foreignCurrency} is null and ${table.foreignTotalMinor} is null
        and ${table.foreignRate} is null and ${table.foreignSource} is null
        and ${table.foreignRateDate} is null
      ) or (
        ${table.foreignCurrency} is not null and ${table.foreignTotalMinor} is not null
        and ${table.foreignRate} is not null and ${table.foreignSource} is not null
        and ${table.foreignRateDate} is not null
      )`,
    ),
    check(
      "expenses_foreign_flag",
      sql`${table.foreignFlag} is null or ${table.foreignFlag} = 'differs_from_reference'`,
    ),
    check(
      "expenses_foreign_source",
      sql`${table.foreignSource} is null or ${table.foreignSource} in ('ecb_daily', 'entered_rate', 'card_statement')`,
    ),
    check(
      "expenses_foreign_rate_positive",
      sql`${table.foreignRate} is null or ${table.foreignRate} > 0`,
    ),
    check(
      "expenses_foreign_currency_differs",
      sql`${table.foreignCurrency} is null or ${table.foreignCurrency} <> ${table.totalCurrency}`,
    ),
  ];
}
