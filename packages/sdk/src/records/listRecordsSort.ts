import type { SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";

import { parseCalendarDate } from "../dates";
import { type KeysetColumn, keysetText, nullsLast, sql } from "../db";
import { parseMoney } from "../money";
import { type FieldValue, fieldValueOf, missingFieldError } from "./recordListField";
import type { RecordListSource } from "./listRecords";
import type { FieldDescription, FieldKind } from "./recordTypeRegistration";
import { optionPosition } from "./optionPosition";
import { valueExpression } from "./recordConditionSql";

/** A field the list sorts by, and the SQL expression of its values. */
type SortField = { name: string; expression: SQL } & (
  | { kind: "money"; currencyExpression: SQL }
  | {
      kind: SortableKind;
      /** What an empty value sorts and pages as, under its null flag. */
      empty: unknown;
      /** A cursor's sort value, checked before it reaches a comparison of that type. */
      cursor: z.ZodType;
      /** A custom field's values sit in the JSONB column, which a module's `toRecord` does not read. */
      isCustom: boolean;
    }
);

type SortableKind = Exclude<
  FieldKind,
  "money" | "person" | "people" | "link" | "markdown" | "labels"
>;

/** The kinds a sort cannot compare. */
const UNSORTABLE_KINDS: readonly FieldKind[] = ["person", "people", "link", "markdown", "labels"];

/**
 * What an empty value sorts and pages as, under its null flag: any value of the field's kind, since
 * a cursor comparison with NULL is never true.
 */
const EMPTY_VALUE: Record<SortableKind, unknown> = {
  text: "",
  choice: "",
  number: "0",
  date: "0001-01-01",
  datetime: "-62135596800.000000",
  boolean: false,
};

/** A choice's stand-in for an empty value: the first option's position, since a choice sorts by position. */
const FIRST_OPTION_POSITION = 0;

/** An instant as Postgres epoch seconds: an exact numeric value across the timestamp range. */
const instantCursor = z.string().regex(/^-?\d{1,15}(\.\d{1,6})?$/);

/** A cursor carries the empty stand-in or an exact money pair, then its title and id. */
export const moneyCursor = z
  .tuple([z.boolean(), z.string(), z.string(), keysetText, z.uuid()])
  .refine(([empty, currency, minor]) =>
    empty ? currency === "" && minor === "0" : parseMoney({ currency, minor }) !== null,
  );

/** A cursor's sort value by kind, checked before it reaches a comparison of that type. */
const CURSOR_VALUE: Record<SortableKind, z.ZodType> = {
  text: keysetText,
  choice: keysetText,
  // Postgres numeric holds up to 131072 digits before the point and 16383 after it.
  number: z.string().regex(/^(-?\d{1,131072}(\.\d{1,16383})?|NaN|-?Infinity)$/),
  // Postgres has no year 0.
  date: z.string().refine((value) => parseCalendarDate(value) !== undefined && value >= "0001"),
  datetime: instantCursor,
  boolean: z.boolean(),
};

/**
 * A sort field's value as the query returns it, which cursors hold when `toRecord` does not carry
 * it: exact money and numeric values or a custom field's stored value; null for the others.
 */
export function sortValueSql(sortField: SortField | undefined): SQL<unknown> {
  if (!sortField) return sql`null`;
  if (sortField.kind === "money") {
    return sql`jsonb_build_array(${sortField.currencyExpression}, (${sortField.expression})::text)`;
  }
  if (sortField.kind === "number") return sql`(${sortField.expression})::numeric::text`;
  if (sortField.kind === "datetime") return sql`(${sortField.expression})::text`;
  return sortField.isCustom ? sortField.expression : sql`null`;
}

/** A record's sort values for the field's null flag and value, an empty one as its stand-in. */
export function cursorValues(
  field: SortField,
  record: { values: Record<string, unknown> },
  sortValue: unknown,
): unknown[] {
  if (field.kind === "money") {
    const [currency, minor] = sortValue as [string | null, string | null];
    return [minor === null, currency ?? "", minor ?? "0"];
  }
  const { name, kind, isCustom, empty } = field;
  const value =
    (isCustom || kind === "number" || kind === "datetime" ? sortValue : record.values[name]) ??
    null;
  return [value === null, value ?? empty];
}

/** The keyset columns of a sort field, with money comparing currency then minor units. */
export function sortColumnsOf(sortField: SortField, descending: boolean): KeysetColumn[] {
  if (sortField.kind === "money") {
    return [
      { expression: sql`${sortField.expression} is null`, descending: false },
      { expression: sql`coalesce(${sortField.currencyExpression}, '')`, descending },
      { expression: sql`coalesce(${sortField.expression}, 0::bigint)`, descending },
    ];
  }
  return nullsLast(sortField.expression, descending, sql`${sortField.empty}`);
}

export function sortFieldOf<Table extends PgTable>(
  source: RecordListSource<Table>,
  customFields: readonly FieldDescription[],
  name: string,
): SortField {
  const field = fieldValueOf(source, customFields, name);
  if (!field) throw missingFieldError(source, customFields, name, "order");
  if (field.kind === "money") {
    return {
      ...field,
      name,
      expression: valueExpression(field),
      currencyExpression: sql`(${field.currencyExpression})::text`,
    };
  }
  if (!field.kind || !isSortableKind(field.kind)) {
    throw new Error(`Field ${name} cannot be sorted.`);
  }
  // A custom choice sorts as its options show, and a custom text ignoring case, as People does.
  const byOption = field.kind === "choice" && field.options !== undefined;
  return {
    name,
    kind: field.kind,
    expression: sortExpression(field),
    empty: byOption ? FIRST_OPTION_POSITION : EMPTY_VALUE[field.kind],
    cursor: byOption ? z.number() : CURSOR_VALUE[field.kind],
    isCustom: field.isCustom,
  };
}

/** A field's values as the order compares them. */
function sortExpression(field: Exclude<FieldValue, { kind: "money" }>): SQL {
  const value = valueExpression(field);
  if (field.kind === "choice" && field.options !== undefined) {
    return optionPosition(field.options, value);
  }
  if (field.kind === "datetime") return instantExpression(value);
  return field.isCustom && field.kind === "text" ? sql`lower(${value})` : value;
}

/** A date-time value as exact epoch seconds, or null when stored text is not a finite instant. */
function instantExpression(value: SQL): SQL {
  return sql`(case when pg_input_is_valid((${value})::text, 'timestamptz') then case when isfinite((${value})::timestamptz) then extract(epoch from (${value})::timestamptz) end end)`;
}

function isSortableKind(kind: Exclude<FieldKind, "money">): kind is SortableKind {
  return !UNSORTABLE_KINDS.includes(kind);
}
