import { getTableColumns, gte, ilike, lte, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";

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
import { inRecordScope, type PermissionObject, type SecurityContext } from "../security";
import type {
  FieldDescription,
  FieldKind,
  PortRecord,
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
  { filter = [], titleContains, order: fieldOrder, ...page }: RecordListArgs,
  source: RecordListSource<Table>,
): Promise<Connection<PortRecord>> {
  const { db, table, id, title, scope, toRecord } = source;
  const sortField = fieldOrder && sortFieldOf(source, fieldOrder.field);
  const descending = fieldOrder?.direction === "DESC";
  const sort: KeysetColumn[] = sortField
    ? nullsLast(
        valueExpression(sortField.kind, sortField.column),
        descending,
        sql`${EMPTY_VALUE[sortField.kind]}`,
      )
    : [];
  const order = keysetOrder(
    [...sort, { expression: sql`${title}`, descending: false }],
    sql`${id}`,
    false,
  );
  const keysetValues: Record<string, z.ZodType<readonly unknown[]>> = {
    title: z.tuple([keysetText, z.uuid()]),
    ...(sortField && {
      [sortField.name]: z.tuple([z.boolean(), CURSOR_VALUE[sortField.kind], keysetText, z.uuid()]),
    }),
  };
  return paginate(
    { ...page, orderBy: fieldOrder },
    {
      order: { field: "title", direction: "ASC" },
      keysetValues,
      fetch: async ({ after, limit }) => {
        const readable = await ctx.recordScope(scope.object, "read");
        // Without a subject column every record is about nobody, which every read grant reaches.
        const inScope = inRecordScope(readable, scope.subject ?? sql`null::uuid`);
        // Drizzle cannot select from a generic table type, only from a table.
        const anyTable: PgTable = table;
        const rows = await db
          .select({ row: getTableColumns(anyTable), exactNumber: exactNumberOf(sortField) })
          .from(anyTable)
          .where(
            and(
              inScope,
              ...filter.map((condition) => conditionSql(source, condition)),
              titleContains ? ilike(title, containsPattern(titleContains)) : undefined,
              after ? afterKeyset(order, after) : undefined,
            ),
          )
          .orderBy(...orderByKeyset(order))
          .limit(limit);
        return rows.map(({ row, exactNumber }) => {
          const record = toRecord(row);
          const sortValues = sortField ? cursorValues(sortField, record, exactNumber) : [];
          return { node: record, values: [...sortValues, record.title, record.id] };
        });
      },
    },
  );
}

/** The one table `listRecords` pages through, and how its rows become records. */
export interface RecordListSource<Table extends PgTable> {
  db: Orm;
  table: Table;
  /** A uuid column: cursors carry the id as a uuid. */
  id: AnyPgColumn;
  /** The title field's column, never null; `toRecord` returns its value as the title, which cursors hold. */
  title: AnyPgColumn;
  /** The object whose read scope applies, and the column of each record's subject; none when every record is about nobody. */
  scope: { object: PermissionObject; subject?: AnyPgColumn };
  /** The port's fields, whose kinds say how a sort compares. */
  fields: readonly FieldDescription[];
  /**
   * The column of each field a filter or the order may name, holding the field's stored value as
   * `toRecord` returns it, which cursors hold.
   */
  columns: Readonly<Record<string, AnyPgColumn>>;
  toRecord: (row: Table["$inferSelect"]) => PortRecord;
}

/** A field the list sorts by, with its kind and column. */
interface SortField {
  name: string;
  kind: SortableKind;
  column: AnyPgColumn;
}

type SortableKind = Exclude<FieldKind, "person" | "people" | "link" | "markdown">;

/**
 * What an empty value sorts and pages as, under its null flag: any value of the field's kind, since
 * a cursor comparison with NULL is never true.
 */
const EMPTY_VALUE: Record<SortableKind, unknown> = {
  text: "",
  choice: "",
  number: "0",
  date: "0001-01-01",
  boolean: false,
};

/** A cursor's sort value by kind, checked before it reaches a comparison of that type. */
const CURSOR_VALUE: Record<SortableKind, z.ZodType> = {
  text: keysetText,
  choice: keysetText,
  // Postgres numeric holds up to 131072 digits before the point and 16383 after it.
  number: z.string().regex(/^(-?\d{1,131072}(\.\d{1,16383})?|NaN|-?Infinity)$/),
  // Postgres has no year 0.
  date: z.string().refine((value) => parseCalendarDate(value) !== undefined && value >= "0001"),
  boolean: z.boolean(),
};

/** A number sort field's exact value as decimal text, which a JavaScript number may round, for its cursor; null otherwise. */
function exactNumberOf(sortField: SortField | undefined): SQL<string | null> {
  return sortField?.kind === "number"
    ? sql<string | null>`(${sortField.column})::numeric::text`
    : sql<null>`null`;
}

/** A record's sort values for the field's null flag and value, an empty one as its stand-in. */
function cursorValues(
  { name, kind }: SortField,
  record: PortRecord,
  exactNumber: string | null,
): unknown[] {
  const value = (kind === "number" ? exactNumber : record.values[name]) ?? null;
  return [value === null, value ?? EMPTY_VALUE[kind]];
}

function sortFieldOf<Table extends PgTable>(
  { fields, columns }: RecordListSource<Table>,
  name: string,
): SortField {
  const kind = fields.find((field) => field.name === name)?.kind;
  if (!kind || kind === "person" || kind === "people" || kind === "link" || kind === "markdown") {
    throw new Error(`Field ${name} cannot be sorted.`);
  }
  return { name, kind, column: columnOf(columns, name) };
}

function conditionSql<Table extends PgTable>(
  { fields, columns }: RecordListSource<Table>,
  condition: RecordCondition,
): SQL | undefined {
  const column = columnOf(columns, condition.field);
  if ("contains" in condition) return ilike(column, containsPattern(condition.contains));
  if ("isEmpty" in condition) return condition.isEmpty ? isNull(column) : isNotNull(column);
  const kind = fields.find(({ name }) => name === condition.field)?.kind;
  const value = kind ? valueExpression(kind, column) : sql`${column}`;
  if ("equals" in condition) return eq(value, condition.equals);
  if ("in" in condition) return inArray(value, [...condition.in]);
  return and(
    condition.from === null ? undefined : gte(value, condition.from),
    condition.to === null ? undefined : lte(value, condition.to),
  );
}

// A number compares as numeric, so a fractional filter or cursor value meets an integer column too.
function valueExpression(kind: FieldKind, column: AnyPgColumn): SQL {
  return kind === "number" ? sql`${column}::numeric` : sql`${column}`;
}

function columnOf(columns: Readonly<Record<string, AnyPgColumn>>, name: string): AnyPgColumn {
  const column = Object.hasOwn(columns, name) ? columns[name] : undefined;
  if (!column) throw new Error(`Field ${name} has no column to filter or sort by.`);
  return column;
}
