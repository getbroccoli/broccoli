import { and, containsPattern, sql } from "@getbroccoli/sdk/db";
import {
  labelConditions,
  recordConditionSql,
  type FieldKind,
  type RecordCondition,
  type RecordListArgs,
} from "@getbroccoli/sdk/records";

import { expenseClaims } from "./expenseClaimsTable";
import type { ClaimStatus, PaymentMethod } from "./statuses";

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
  excludedStatuses?: readonly ClaimStatus[] | null;
  employeeIds?: readonly string[] | null;
  excludedEmployeeIds?: readonly string[] | null;
  submittedFrom?: string | null;
  submittedTo?: string | null;
  paidFrom?: string | null;
  paidTo?: string | null;
  paymentMethods?: readonly PaymentMethod[] | null;
  labels?: RecordListArgs["labels"] | null;
  titleContains?: string | null;
  searchWords?: readonly string[];
}

/** Every condition of `filter` in one SQL expression. */
export function claimWhere(filter: ClaimFilter): Sql | undefined {
  return and(
    filter.readable,
    oneOf(expenseClaims.id, filter.claimIds),
    oneOf(expenseClaims.status, filter.statuses),
    noneOf(expenseClaims.status, filter.excludedStatuses),
    oneOf(expenseClaims.employeeId, filter.employeeIds),
    noneOf(expenseClaims.employeeId, filter.excludedEmployeeIds),
    between(submittedOn(), filter.submittedFrom, filter.submittedTo),
    between(expenseClaims.paidOn, filter.paidFrom, filter.paidTo),
    oneOf(expenseClaims.paymentMethod, filter.paymentMethods),
    filter.labels ? labelConditions(expenseClaims.id, filter.labels) : undefined,
    contains(shownTitle(), filter.titleContains),
    ...(filter.searchWords ?? []).map((word) => contains(shownTitle(), word)),
  );
}

/**
 * One SQL piece per record condition. An empty inclusion list matches nothing, and so does a
 * field this port does not store. Labels are applied separately, from the filter core already built.
 */
export function claimConditionWhere(conditions: readonly RecordCondition[]): Sql | undefined {
  return and(...conditions.map(oneCondition));
}

function oneCondition(condition: RecordCondition): Sql | undefined {
  if (condition.field === "labels") return undefined;
  if ("in" in condition && condition.in.length === 0) return sql`false`;
  const field = fieldSql(condition.field);
  if (!field) return sql`false`;
  return recordConditionSql(field.expression, field.kind, condition);
}

/** The calendar day the claim was submitted, in London. */
function submittedOn(): Sql {
  return sql`(${expenseClaims.submittedAt} at time zone 'Europe/London')::date`;
}

/** The title a caller sees. A blank title is "Claim of {day}", in the same words as the screen. */
function shownTitle(): Sql {
  return sql`coalesce(nullif(btrim(${expenseClaims.title}), ''), 'Claim of ' || ${dayText(submittedOn())})`;
}

/** `formatDay` in SQL: "8 Sept 2026", as en-GB alone shortens September to four letters. */
function dayText(day: Sql): Sql {
  return sql`replace(to_char(${day}, 'FMDD Mon YYYY'), 'Sep', 'Sept')`;
}

function fieldSql(name: string): { kind: FieldKind; expression: Sql } | undefined {
  if (name === "title") return { kind: "text", expression: shownTitle() };
  if (name === "employee")
    return { kind: "person", expression: sql`${expenseClaims.employeeId}::text` };
  if (name === "submitted") return { kind: "date", expression: submittedOn() };
  if (name === "status") return { kind: "choice", expression: sql`${expenseClaims.status}::text` };
  if (name === "paidOn") return { kind: "date", expression: sql`${expenseClaims.paidOn}` };
  if (name === "paymentMethod") {
    return { kind: "choice", expression: sql`${expenseClaims.paymentMethod}::text` };
  }
  return undefined;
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
