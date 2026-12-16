import type { PgTable } from "drizzle-orm/pg-core";

import { and, sql } from "../db";
import type { SecurityContext } from "../security";
import { matchingConditions, type RecordListSource, tableSourceOf } from "./listRecords";
import type { RecordCountArgs } from "./recordTypeRegistration";

/**
 * `RecordPort.count` for records kept in one table: one `count(*)` over the records the caller may
 * read that meet the conditions, with the same readable scope, filters, title and word search,
 * custom fields and labels as `listRecords`.
 */
export async function countRecords<Table extends PgTable>(
  ctx: SecurityContext,
  { filter = [], titleContains, search, customFields = [], labels }: RecordCountArgs,
  source: RecordListSource<Table>,
): Promise<number> {
  const listSource = tableSourceOf(source);
  const { db, scope, table } = listSource;
  const readable = await ctx.recordScope(scope.object, "read");
  // Drizzle cannot select from a generic table type, only from a table.
  const anyTable: PgTable = table;
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(anyTable)
    .where(
      and(
        ...matchingConditions(listSource, readable, {
          filter,
          titleContains,
          search,
          customFields,
          labels,
        }),
      ),
    );
  return rows[0]?.count ?? 0;
}
