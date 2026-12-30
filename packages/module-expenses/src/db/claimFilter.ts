import { and, sql } from "@getbroccoli/sdk/db";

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
}

/** Every condition of `filter` in one SQL expression. */
export function claimWhere(filter: ClaimFilter): Sql | undefined {
  return and(
    filter.readable,
    oneOf(expenseClaims.id, filter.claimIds),
    oneOf(expenseClaims.status, filter.statuses),
    oneOf(expenseClaims.employeeId, filter.employeeIds),
  );
}

function oneOf(column: SqlPiece, values: readonly string[] | null | undefined): Sql | undefined {
  if (values == null) return undefined;
  if (values.length === 0) return sql`false`;
  // `::text` so a uuid column compares with the same array as a text column.
  return sql`${column}::text = any(${sql.param([...values])}::text[])`;
}
