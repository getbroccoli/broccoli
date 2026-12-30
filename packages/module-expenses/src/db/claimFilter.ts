import { and, sql } from "@getbroccoli/sdk/db";
import { labelConditions, type RecordListArgs } from "@getbroccoli/sdk/records";

import { claimSubmittedDaySql } from "./claimTexts";
import { expenseClaims } from "./expenseClaimsTable";
import type { ClaimStatus } from "./statuses";

/** A SQL expression `.where` accepts. The SDK does not export Drizzle's `SQL` type. */
type Sql = ReturnType<typeof sql>;

/** A column or a SQL expression `and` can combine. */
type SqlPiece = NonNullable<Parameters<typeof and>[0]>;

/**
 * The claims a list or an export keeps. A null or absent list means no filter. An empty list
 * matches nothing.
 */
export interface ClaimFilter {
  readable: Sql;
  claimIds?: readonly string[] | null;
  statuses?: readonly ClaimStatus[] | null;
  employeeIds?: readonly string[] | null;
  excludedEmployeeIds?: readonly string[] | null;
  submittedFrom?: string | null;
  submittedTo?: string | null;
  labels?: RecordListArgs["labels"] | null;
}

/** Every condition of `filter` in one SQL expression. */
export function claimWhere(filter: ClaimFilter): Sql | undefined {
  return and(
    filter.readable,
    oneOf(expenseClaims.id, filter.claimIds),
    oneOf(expenseClaims.status, filter.statuses),
    oneOf(expenseClaims.employeeId, filter.employeeIds),
    noneOf(expenseClaims.employeeId, filter.excludedEmployeeIds),
    between(claimSubmittedDaySql(), filter.submittedFrom, filter.submittedTo),
    filter.labels ? labelConditions(expenseClaims.id, filter.labels) : undefined,
  );
}

function oneOf(column: SqlPiece, values: readonly string[] | null | undefined): Sql | undefined {
  if (values == null) return undefined;
  if (values.length === 0) return sql`false`;
  // `::text` so a uuid column compares with the same array as a text column.
  return sql`${column}::text = any(${sql.param([...values])}::text[])`;
}

function noneOf(column: SqlPiece, values: readonly string[] | null | undefined): Sql | undefined {
  if (!values?.length) return undefined;
  return sql`${column}::text <> all(${sql.param([...values])}::text[])`;
}

function between(
  column: SqlPiece,
  from: string | null | undefined,
  to: string | null | undefined,
): Sql | undefined {
  if (!from && !to) return undefined;
  return and(
    from ? sql`${column} >= ${from}` : undefined,
    to ? sql`${column} <= ${to}` : undefined,
  );
}
