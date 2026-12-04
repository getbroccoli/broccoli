import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";

import {
  afterKeyset,
  and,
  type Connection,
  keysetOrder,
  type Orm,
  orderByKeyset,
  paginate,
  sql,
} from "../db";
import { inRecordScope, type PermissionObject, type SecurityContext } from "../security";
import type { PortRecord, RecordListArgs } from "./recordTypeRegistration";

/**
 * `RecordPort.list` for records kept in one table: once the caller's read scope is known, one
 * query per page, the scope applied before the limit, ordered by title then id.
 */
export function listRecords<Table extends PgTable>(
  ctx: SecurityContext,
  args: RecordListArgs,
  source: RecordListSource<Table>,
): Promise<Connection<PortRecord>> {
  const { db, table, id, title, scope, toRecord } = source;
  const order = keysetOrder([{ expression: sql`${title}`, descending: false }], sql`${id}`, false);
  return paginate(args, {
    order: { field: "title", direction: "ASC" },
    keysetValues: { title: z.tuple([z.string(), z.uuid()]) },
    fetch: async ({ after, limit }) => {
      const readable = await ctx.recordScope(scope.object, "read");
      // Without a subject column every record is about nobody, which every read grant reaches.
      const inScope = inRecordScope(readable, scope.subject ?? sql`null::uuid`);
      // Drizzle cannot select from a generic table type, only from a table.
      const anyTable: PgTable = table;
      const rows = await db
        .select()
        .from(anyTable)
        .where(and(inScope, after ? afterKeyset(order, after) : undefined))
        .orderBy(...orderByKeyset(order))
        .limit(limit);
      return rows.map((row) => {
        const record = toRecord(row);
        return { node: record, values: [record.title, record.id] };
      });
    },
  });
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
  toRecord: (row: Table["$inferSelect"]) => PortRecord;
}
