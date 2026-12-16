import { getTableColumns, gte, ilike, lte, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";

import { invalidInput } from "../applicationError";
import { parseCalendarDate } from "../dates";
import {
  afterKeyset,
  and,
  type Connection,
  containsPattern,
  eq,
  inArray,
  isNotNull,
  isNull,
  type KeysetColumn,
  keysetOrder,
  keysetText,
  nullsLast,
  type Orm,
  orderByKeyset,
  paginate,
  sql,
} from "../db";
import {
  inRecordScope,
  type PermissionObject,
  type RecordScope,
  type SecurityContext,
} from "../security";
import { labelConditions } from "./labelConditions";
import { optionPosition } from "./optionPosition";
import type { RecordStorage } from "./recordStorage";
import type {
  FieldDescription,
  FieldKind,
  PortRecord,
  RecordCountArgs,
  RecordCondition,
  RecordListArgs,
} from "./recordTypeRegistration";

/**
 * `RecordPort.list` for records kept in one table: once the caller's read scope is known, one
 * query per page, the scope and filters applied before the limit, ordered by the order's field
 * with empty values last, then by title and id.
 */
export function listRecords<Table extends PgTable>(
  ctx: SecurityContext,
  { order: fieldOrder, customFields = [], ...args }: RecordListArgs,
  source: RecordListSource<Table>,
): Promise<Connection<PortRecord>> {
  const listSource = tableSourceOf(source);
  const { db, title, scope, table, id, toRecord } = listSource;
  const sortField = fieldOrder && sortFieldOf(listSource, customFields, fieldOrder.field);
  const descending = fieldOrder?.direction === "DESC";
  const sort: KeysetColumn[] = sortField
    ? nullsLast(sortField.expression, descending, sql`${sortField.empty}`)
    : [];
  const order = keysetOrder(
    [...sort, { expression: sql`${title}`, descending: false }],
    sql`${id}`,
    false,
  );
  const keysetValues: Record<string, z.ZodType<readonly unknown[]>> = {
    title: z.tuple([keysetText, z.uuid()]),
    ...(sortField && {
      [sortField.name]: z.tuple([z.boolean(), sortField.cursor, keysetText, z.uuid()]),
    }),
  };
  return paginate(
    { ...args, orderBy: fieldOrder },
    {
      order: { field: "title", direction: "ASC" },
      keysetValues,
      fetch: async ({ after, limit }) => {
        const readable = await ctx.recordScope(scope.object, "read");
        // Drizzle cannot select from a generic table type, only from a table.
        const anyTable: PgTable = table;
        const rows = await db
          .select({ row: getTableColumns(anyTable), sortValue: sortValueSql(sortField) })
          .from(anyTable)
          .where(
            and(
              ...matchingConditions(listSource, readable, { ...args, customFields }),
              after ? afterKeyset(order, after) : undefined,
            ),
          )
          .orderBy(...orderByKeyset(order))
          .limit(limit);
        return rows.map(({ row, sortValue }) => {
          const record = toRecord(row);
          const sortValues = sortField ? cursorValues(sortField, record, sortValue) : [];
          return { node: record, values: [...sortValues, record.title, record.id] };
        });
      },
    },
  );
}

/**
 * The conditions a listed or counted record meets: readable by the caller, and the list's filters,
 * labels and title search.
 */
export function matchingConditions<Table extends PgTable>(
  source: ReturnType<typeof tableSourceOf<Table>>,
  readable: RecordScope,
  { filter = [], titleContains, customFields = [], labels }: RecordCountArgs,
): (SQL | undefined)[] {
  return [
    // Without a subject column every record is about nobody, which every read grant reaches.
    inRecordScope(readable, source.scope.subject ?? sql`null::uuid`),
    ...filter.map((condition) => conditionSql(source, customFields, condition)),
    labels && labelConditions(source.id, labels),
    titleContains ? ilike(source.title, containsPattern(titleContains)) : undefined,
  ];
}

/** The source with its table and columns in one shape, whether it names them or a storage does. */
export function tableSourceOf<Table extends PgTable>(source: RecordListSource<Table>) {
  const { db, title, scope, fields, customFields: customColumn, toRecord } = source;
  const { table, id, columns } = "storage" in source ? source.storage : source;
  return {
    db,
    table,
    id,
    title,
    scope,
    fields,
    columns,
    ...(customColumn && { customFields: customColumn }),
    toRecord,
  } satisfies RecordListSource<Table>;
}

/** Applies a parsed record condition to a stored field's SQL value. */
export function recordConditionSql(
  expression: SQL,
  kind: FieldKind | undefined,
  condition: RecordCondition,
): SQL | undefined {
  if ("contains" in condition) return ilike(expression, containsPattern(condition.contains));
  if ("isEmpty" in condition) {
    return condition.isEmpty ? isNull(expression) : isNotNull(expression);
  }
  const value = valueExpression({ expression, kind });
  if ("equals" in condition) return eq(value, condition.equals);
  if ("in" in condition) return inArray(value, [...condition.in]);
  if ("notIn" in condition) {
    if (condition.notIn.length === 0) return sql`true`;
    return sql`(${value} is null or not (${inArray(value, [...condition.notIn])}))`;
  }
  return and(
    condition.from === null ? undefined : gte(value, condition.from),
    condition.to === null ? undefined : lte(value, condition.to),
  );
}

/** The one table `listRecords` pages through, and how its rows become records. */
export type RecordListSource<Table extends PgTable> = RecordListDetails<Table> &
  (
    | {
        table: Table;
        /** A uuid column: cursors carry the id as a uuid. */
        id: AnyPgColumn;
        /**
         * The column of each field a filter or the order may name, holding the field's stored value
         * as `toRecord` returns it, which cursors hold.
         */
        columns: Readonly<Record<string, AnyPgColumn>>;
      }
    | {
        /** The table and its field columns, named once by `recordStorage`. */
        storage: RecordStorage<Table>;
        table?: never;
        id?: never;
        columns?: never;
      }
  );

/** What a list source says besides where its rows live. */
interface RecordListDetails<Table extends PgTable> {
  db: Orm;
  /** The title field's column, never null; `toRecord` returns its value as the title, which cursors hold. */
  title: AnyPgColumn;
  /** The object whose read scope applies, and the column of each record's subject; none when every record is about nobody. */
  scope: { object: PermissionObject; subject?: AnyPgColumn };
  /** The port's fields, whose kinds say how a sort compares. */
  fields: readonly FieldDescription[];
  /** The JSONB column holding each custom field's value by field id, for the fields `args.customFields` names. */
  customFields?: AnyPgColumn;
  toRecord: (row: Table["$inferSelect"]) => PortRecord;
}

/** A field the list sorts by, and the SQL expression of its values. */
interface SortField {
  name: string;
  kind: SortableKind;
  expression: SQL;
  /** What an empty value sorts and pages as, under its null flag. */
  empty: unknown;
  /** A cursor's sort value, checked before it reaches a comparison of that type. */
  cursor: z.ZodType;
  /** A custom field's values sit in the JSONB column, which a module's `toRecord` does not read. */
  isCustom: boolean;
}

/** A field a filter or the order names: its kind, when a source describes one, and the expression of its values. */
interface FieldValue {
  kind?: FieldKind;
  expression: SQL;
  isCustom: boolean;
  /** A choice's options in the order they show, with their stored position when they have one. */
  options?: readonly { id: string; position?: number }[];
}

type SortableKind = Exclude<FieldKind, "person" | "people" | "link" | "markdown" | "labels">;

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
 * it: a number's exact decimal text, a custom field's stored value; null for the others.
 */
function sortValueSql(sortField: SortField | undefined): SQL<unknown> {
  if (!sortField) return sql`null`;
  if (sortField.kind === "number") return sql`(${sortField.expression})::numeric::text`;
  if (sortField.kind === "datetime") return sql`(${sortField.expression})::text`;
  return sortField.isCustom ? sortField.expression : sql`null`;
}

/** A record's sort values for the field's null flag and value, an empty one as its stand-in. */
function cursorValues(
  { name, kind, isCustom, empty }: SortField,
  record: PortRecord,
  sortValue: unknown,
): unknown[] {
  const value =
    (isCustom || kind === "number" || kind === "datetime" ? sortValue : record.values[name]) ??
    null;
  return [value === null, value ?? empty];
}

function sortFieldOf<Table extends PgTable>(
  source: RecordListSource<Table>,
  customFields: readonly FieldDescription[],
  name: string,
): SortField {
  const field = fieldValueOf(source, customFields, name);
  if (!field) throw missingFieldError(source, customFields, name, "order");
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
function sortExpression(field: FieldValue): SQL {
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

function isSortableKind(kind: FieldKind): kind is SortableKind {
  return !UNSORTABLE_KINDS.includes(kind);
}

function conditionSql<Table extends PgTable>(
  source: RecordListSource<Table>,
  customFields: readonly FieldDescription[],
  condition: RecordCondition,
): SQL | undefined {
  const field = fieldValueOf(source, customFields, condition.field);
  if (!field) throw missingFieldError(source, customFields, condition.field, "filter");
  return recordConditionSql(field.expression, field.kind, condition);
}

/**
 * The refusal of a field a filter or the order names that the source has no column for: a custom
 * field `args.customFields` offers, and the source has no custom column for, is invalid input;
 * any other field is the port's own error.
 */
function missingFieldError<Table extends PgTable>(
  { customFields: customColumn }: RecordListSource<Table>,
  customFields: readonly FieldDescription[],
  name: string,
  argument: "filter" | "order",
): Error {
  if (customColumn || !customFields.some((field) => field.name === name)) {
    return argument === "order"
      ? new Error(`Field ${name} cannot be sorted.`)
      : new Error(`Field ${name} has no column to filter by.`);
  }
  return argument === "order"
    ? invalidInput([{ field: `order.${name}`, code: "not_sortable" }])
    : invalidInput([{ field: `filter.${name}`, code: "not_filterable" }]);
}

/** A field's value as filters and cursors compare it: a number as numeric, a custom boolean cast from its JSON text. */
export function valueExpression({
  kind,
  expression,
}: Pick<FieldValue, "kind" | "expression">): SQL {
  return kind === "number" ? sql`(${expression})::numeric` : expression;
}

/** The field column map of a source, whether it names its columns or a storage does. */
function columnsOf<Table extends PgTable>(
  source: RecordListSource<Table>,
): Readonly<Record<string, AnyPgColumn>> {
  return "storage" in source && source.storage
    ? source.storage.columns
    : (source as { columns: Readonly<Record<string, AnyPgColumn>> }).columns;
}

export function fieldValueOf<Table extends PgTable>(
  source: RecordListSource<Table>,
  customFields: readonly FieldDescription[],
  name: string,
): FieldValue | undefined {
  const { fields, customFields: customColumn } = source;
  const columns = columnsOf(source);
  const column = Object.hasOwn(columns, name) ? columns[name] : undefined;
  if (column) {
    const kind = fields.find((field) => field.name === name)?.kind;
    return { kind, expression: sql`${column}`, isCustom: false };
  }
  const custom = customFields.find((field) => field.name === name);
  if (!custom || !customColumn) return undefined;
  // The JSONB path holds every custom value as text, cast to what its kind compares.
  const text = sql`${customColumn}->>${name}`;
  return {
    kind: custom.kind,
    expression: custom.kind === "boolean" ? sql`(${text})::boolean` : text,
    isCustom: true,
    ...(custom.options && { options: custom.options }),
  };
}
