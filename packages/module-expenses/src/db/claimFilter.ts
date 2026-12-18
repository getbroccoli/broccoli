import { and, containsPattern, sql } from "@getbroccoli/sdk/db";

import { expenseClaims } from "./expenseClaimsTable";
import type { ClaimStatus, PaymentMethod } from "./statuses";

/** A SQL expression `.where` accepts. The SDK does not export Drizzle's `SQL` type. */
type Sql = ReturnType<typeof sql>;

/** A column or a SQL expression `and` can combine. */
type SqlPiece = NonNullable<Parameters<typeof and>[0]>;

/**
 * Label conditions core already checked. An empty `anyOf` matches nothing. `none` is unlabelled.
 * `noneOf` keeps unlabelled claims. `mustHaveLabels` requires at least one.
 */
export interface ClaimLabelFilter {
  recordType: string;
  anyOf?: readonly string[];
  none?: boolean;
  noneOf?: readonly string[];
  mustHaveLabels?: boolean;
  alsoAnyOf?: readonly (readonly string[])[];
}

/**
 * The claims a list or an export keeps. A null or absent list means no filter. An empty list
 * matches nothing.
 */
export interface ClaimFilter {
  readable: Sql;
  statuses?: readonly ClaimStatus[] | null;
  excludedStatuses?: readonly ClaimStatus[] | null;
  employeeIds?: readonly string[] | null;
  excludedEmployeeIds?: readonly string[] | null;
  submittedFrom?: string | null;
  submittedTo?: string | null;
  paidFrom?: string | null;
  paidTo?: string | null;
  paymentMethods?: readonly PaymentMethod[] | null;
  labels?: ClaimLabelFilter | null;
  titleContains?: string | null;
  searchWords?: readonly string[];
}

/** Every condition of `filter` in one SQL expression. */
export function claimWhere(filter: ClaimFilter): Sql | undefined {
  return and(
    filter.readable,
    oneOf(expenseClaims.status, filter.statuses),
    noneOf(expenseClaims.status, filter.excludedStatuses),
    oneOf(expenseClaims.employeeId, filter.employeeIds),
    noneOf(expenseClaims.employeeId, filter.excludedEmployeeIds),
    between(submittedOn(), filter.submittedFrom, filter.submittedTo),
    between(expenseClaims.paidOn, filter.paidFrom, filter.paidTo),
    oneOf(expenseClaims.paymentMethod, filter.paymentMethods),
    labelWhere(filter.labels),
    contains(expenseClaims.title, filter.titleContains),
    ...(filter.searchWords ?? []).map((word) => contains(expenseClaims.title, word)),
  );
}

/** The calendar day the claim was submitted, in London. */
function submittedOn(): Sql {
  return sql`(${expenseClaims.submittedAt} at time zone 'Europe/London')::date`;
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

function contains(column: SqlPiece, text: string | null | undefined): Sql | undefined {
  if (!text) return undefined;
  return sql`${column} ilike ${containsPattern(text)}`;
}

function labelWhere(labels: ClaimLabelFilter | null | undefined): Sql | undefined {
  if (!labels) return undefined;
  return and(
    labels.none ? labelled(labels.recordType, "none") : undefined,
    labels.mustHaveLabels ? labelled(labels.recordType, "some") : undefined,
    labels.anyOf ? anyLabels(labels.recordType, labels.anyOf) : undefined,
    labels.noneOf?.length ? excludingLabels(labels.recordType, labels.noneOf) : undefined,
    ...(labels.alsoAnyOf ?? []).map((ids) => anyLabels(labels.recordType, ids)),
  );
}

function anyLabels(recordType: string, ids: readonly string[]): Sql {
  if (ids.length === 0) return sql`false`;
  return labelled(recordType, "any", ids);
}

function excludingLabels(recordType: string, ids: readonly string[]): Sql {
  return sql`not ${labelled(recordType, "any", ids)}`;
}

/** A claim's labels in `record_labels`. The module queries that core table because label filters are not on the public SDK. */
function labelled(
  recordType: string,
  mode: "any" | "none" | "some",
  ids: readonly string[] = [],
): Sql {
  const labelMatch =
    mode === "any" ? sql`and label_id = any(${sql.param([...ids])}::uuid[])` : sql``;
  const exists = sql`exists (
    select 1 from record_labels
    where record_type = ${recordType}
      and record_id = ${expenseClaims.id}::text
      ${labelMatch}
  )`;
  return mode === "none" ? sql`not ${exists}` : exists;
}
