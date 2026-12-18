import { and, containsPattern, sql } from "@getbroccoli/sdk/db";
import { recordConditionSql, type FieldKind, type RecordCondition } from "@getbroccoli/sdk/records";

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
interface ClaimLabelFilter {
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
  return sql`coalesce(nullif(btrim(${expenseClaims.title}), ''), 'Claim of ' || ${shortLondonDay(submittedOn())})`;
}

/** `formatShortDay` in SQL: "Tue 8 Sept". September keeps en-GB's "Sept". */
function shortLondonDay(day: Sql): Sql {
  return sql`(case extract(dow from ${day})::int
      when 0 then 'Sun' when 1 then 'Mon' when 2 then 'Tue' when 3 then 'Wed'
      when 4 then 'Thu' when 5 then 'Fri' else 'Sat' end)
    || ' ' || extract(day from ${day})::int::text || ' ' ||
    (case extract(month from ${day})::int
      when 1 then 'Jan' when 2 then 'Feb' when 3 then 'Mar' when 4 then 'Apr'
      when 5 then 'May' when 6 then 'Jun' when 7 then 'Jul' when 8 then 'Aug'
      when 9 then 'Sept' when 10 then 'Oct' when 11 then 'Nov' else 'Dec' end)`;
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
