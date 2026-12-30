import { getTableColumns, ilike, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";

import {
  afterKeyset,
  and,
  type Connection,
  containsPattern,
  keysetOrder,
  keysetText,
  type Orm,
  orderByKeyset,
  paginate,
  sql,
} from "../db";
import type { PermissionObject, SecurityContext } from "../security";
import { labelConditions } from "./labelConditions";
import { recordConditionSql } from "./recordConditionSql";
import { readableConditionOf } from "./recordProperty";
import type { RecordStorage } from "./recordStorage";
import {
  cursorValues,
  moneyCursor,
  sortColumnsOf,
  sortFieldOf,
  sortValueSql,
} from "./listRecordsSort";
import { fieldValueOf, missingFieldError } from "./recordListField";
import { searchConditionsOf } from "./searchConditions";
import type {
  FieldDescription,
  PortRecord,
  RecordCountArgs,
  RecordCondition,
  RecordListArgs,
  RecordProperty,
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
  const { db, title, table, id, toRecord } = listSource;
  const sortField = fieldOrder && sortFieldOf(listSource, customFields, fieldOrder.field);
  const descending = fieldOrder?.direction === "DESC";
  const sort = sortField ? sortColumnsOf(sortField, descending) : [];
  const order = keysetOrder(
    [...sort, { expression: sql`${title}`, descending: false }],
    sql`${id}`,
    false,
  );
  const keysetValues: Record<string, z.ZodType<readonly unknown[]>> = {
    title: z.tuple([keysetText, z.uuid()]),
    ...(sortField && {
      [sortField.name]:
        sortField.kind === "money"
          ? moneyCursor
          : z.tuple([z.boolean(), sortField.cursor, keysetText, z.uuid()]),
    }),
  };
  return paginate(
    { ...args, orderBy: fieldOrder },
    {
      order: { field: "title", direction: "ASC" },
      keysetValues,
      fetch: async ({ after, limit }) => {
        const readable = await readableConditionOf(ctx, listSource);
        // Drizzle cannot select from a generic table type, only from a table.
        const anyTable: PgTable = table;
        const rows = await db
          .select({
            row: getTableColumns(anyTable),
            title: sql<string>`${title}`,
            sortValue: sortValueSql(sortField),
          })
          .from(anyTable)
          .where(
            and(
              ...matchingConditions(listSource, readable, { ...args, customFields }),
              after ? afterKeyset(order, after) : undefined,
            ),
          )
          .orderBy(...orderByKeyset(order))
          .limit(limit);
        return rows.map(({ row, title: rowTitle, sortValue }) => {
          const record = toRecord(row, rowTitle);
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
  readable: SQL,
  { filter = [], titleContains, search, customFields = [], labels }: RecordCountArgs,
): (SQL | undefined)[] {
  return [
    readable,
    ...filter.map((condition) => conditionSql(source, customFields, condition)),
    labels && labelConditions(source.id, labels),
    titleContains ? ilike(source.title, containsPattern(titleContains)) : undefined,
    ...searchConditionsOf(source, search),
  ];
}

/** The source with its table and columns in one shape, whether it names them or a storage does. */
export function tableSourceOf<Table extends PgTable>(source: RecordListSource<Table>) {
  const {
    db,
    title,
    titleField,
    scope,
    fields,
    customFields: customColumn,
    property,
    toRecord,
  } = source;
  const { table, id, columns, money, expressions } = "storage" in source ? source.storage : source;
  return {
    db,
    table,
    id,
    title,
    ...(titleField !== undefined && { titleField }),
    scope,
    fields,
    columns,
    ...(money && { money }),
    ...(expressions && { expressions }),
    ...(customColumn && { customFields: customColumn }),
    ...(property && { property }),
    toRecord,
  } satisfies RecordListSource<Table>;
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
        /** Each money field's two columns, by field name. */
        money?: RecordStorage<Table>["money"];
        /** Each formula field's SQL value, by field name. */
        expressions?: RecordStorage<Table>["expressions"];
      }
    | {
        /** The table and its field columns, named once by `recordStorage`. */
        storage: RecordStorage<Table>;
        table?: never;
        id?: never;
        columns?: never;
        money?: never;
        expressions?: never;
      }
  );

/** What a list source says besides where its rows live. */
interface RecordListDetails<Table extends PgTable> {
  db: Orm;
  /**
   * The title field's column, or a formula of its text; never null. `toRecord` returns its value as
   * the title, which cursors hold.
   */
  title: AnyPgColumn | SQL;
  /**
   * The port's title field name, so its searchable descriptor needs no column mapping; defaults to
   * the title column's SQL name, which a formula does not have.
   */
  titleField?: string;
  /** The object whose read scope applies, and the column of each record's subject; none when every record is about nobody. */
  scope: { object: PermissionObject; subject?: AnyPgColumn };
  /** The registered property whose value narrows the reading grants; the same object as the registration's. */
  property?: RecordProperty;
  /** The port's fields, whose kinds say how a sort compares. */
  fields: readonly FieldDescription[];
  /** The JSONB column holding each custom field's value by field id, for the fields `args.customFields` names. */
  customFields?: AnyPgColumn;
  /** A row as its record; `title` is the title's value, for a title that is a formula. */
  toRecord: (row: Table["$inferSelect"], title: string) => PortRecord;
}

function conditionSql<Table extends PgTable>(
  source: RecordListSource<Table>,
  customFields: readonly FieldDescription[],
  condition: RecordCondition,
): SQL | undefined {
  const field = fieldValueOf(source, customFields, condition.field);
  if (!field) throw missingFieldError(source, customFields, condition.field, "filter");
  return recordConditionSql(
    field.expression,
    field.kind,
    condition,
    field.kind === "money" ? field.currencyExpression : undefined,
  );
}
