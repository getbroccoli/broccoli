import { gte, ilike, lte, type SQL } from "drizzle-orm";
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
    ? nullsLast(sortExpression(sortField), descending, EMPTY_SORT_VALUE[sortField.kind])
    : [];
  const order = keysetOrder(
    [...sort, { expression: sql`${title}`, descending: false }],
    sql`${id}`,
    false,
  );
  const keysetValues: Record<string, z.ZodType<readonly unknown[]>> = {
    title: z.tuple([z.string(), z.uuid()]),
    ...(sortField && {
      [sortField.name]: z.tuple([z.boolean(), CURSOR_VALUE[sortField.kind], z.string(), z.uuid()]),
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
          .select()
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
        return rows.map((row) => {
          const record = toRecord(row);
          const sortValues = sortField ? cursorValues(sortField, record) : [];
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

type SortableKind = Exclude<FieldKind, "person" | "link">;

// An empty value sorts under its null flag, so any value of the column's type stands in for it.
const EMPTY_SORT_VALUE: Record<SortableKind, SQL> = {
  text: sql`''`,
  choice: sql`''`,
  number: sql`0`,
  date: sql`'0001-01-01'::date`,
  boolean: sql`false`,
};

const EMPTY_CURSOR_VALUE: Record<SortableKind, unknown> = {
  text: "",
  choice: "",
  number: 0,
  date: "0001-01-01",
  boolean: false,
};

const CURSOR_VALUE: Record<SortableKind, z.ZodType> = {
  text: z.string(),
  choice: z.string(),
  number: z.number(),
  date: z.string().refine((value) => parseCalendarDate(value) !== undefined),
  boolean: z.boolean(),
};

// A number sorts as numeric, so a cursor's number compares with an integer column too.
function sortExpression({ kind, column }: SortField): SQL {
  return kind === "number" ? sql`${column}::numeric` : sql`${column}`;
}

/** A record's sort values for the field's null flag and value, an empty one as its stand-in. */
function cursorValues({ name, kind }: SortField, record: PortRecord): unknown[] {
  const value = record.values[name] ?? null;
  return [value === null, value ?? EMPTY_CURSOR_VALUE[kind]];
}

function sortFieldOf<Table extends PgTable>(
  { fields, columns }: RecordListSource<Table>,
  name: string,
): SortField {
  const kind = fields.find((field) => field.name === name)?.kind;
  if (!kind || kind === "person" || kind === "link") {
    throw new Error(`Field ${name} cannot be sorted.`);
  }
  return { name, kind, column: columnOf(columns, name) };
}

function conditionSql<Table extends PgTable>(
  { columns }: RecordListSource<Table>,
  condition: RecordCondition,
): SQL | undefined {
  const column = columnOf(columns, condition.field);
  if ("equals" in condition) return eq(column, condition.equals);
  if ("in" in condition) return condition.in.length > 0 ? inArray(column, condition.in) : sql`false`;
  if ("isEmpty" in condition) return condition.isEmpty ? isNull(column) : isNotNull(column);
  if ("contains" in condition) return ilike(column, containsPattern(condition.contains));
  return and(
    condition.from === null ? undefined : gte(column, condition.from),
    condition.to === null ? undefined : lte(column, condition.to),
  );
}

function columnOf(columns: Readonly<Record<string, AnyPgColumn>>, name: string): AnyPgColumn {
  const column = Object.hasOwn(columns, name) ? columns[name] : undefined;
  if (!column) throw new Error(`Field ${name} has no column to filter or sort by.`);
  return column;
}
