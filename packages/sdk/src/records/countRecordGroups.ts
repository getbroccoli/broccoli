import type { PgTable } from "drizzle-orm/pg-core";

import { and, sql } from "../db";
import type { SecurityContext } from "../security";
import {
  fieldValueOf,
  matchingConditions,
  type RecordListSource,
  tableSourceOf,
} from "./listRecords";
import { valueExpression } from "./recordConditionSql";
import type { RecordGroup, RecordGroupArgs } from "./recordTypeRegistration";

/** The most groups a grouped list shows; a field with more is refused. */
export const RECORD_GROUPS_MAX = 50;

/**
 * `RecordPort.groups` for records kept in one table: one GROUP BY over the records the caller may
 * read that meet the conditions, in no set order, at most RECORD_GROUPS_MAX + 1 groups so a caller
 * can tell there are too many.
 */
export async function countRecordGroups<Table extends PgTable>(
  ctx: SecurityContext,
  { field, filter = [], titleContains, search, customFields = [], labels }: RecordGroupArgs,
  source: RecordListSource<Table>,
): Promise<RecordGroup[]> {
  const listSource = tableSourceOf(source);
  const { db, scope, table } = listSource;
  const grouped = fieldValueOf(listSource, customFields, field);
  if (!grouped) throw new Error(`Field ${field} has no column to group by.`);
  const value = valueExpression(grouped);
  const readable = await ctx.recordScope(scope.object, "read");
  // Drizzle cannot select from a generic table type, only from a table.
  const anyTable: PgTable = table;
  const rows = await db
    .select({ value: sql<string | boolean | null>`${value}`, count: sql<number>`count(*)::int` })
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
    )
    // By position: a JSONB key is bound once per use, so Postgres sees two different expressions.
    .groupBy(sql`1`)
    .limit(RECORD_GROUPS_MAX + 1);
  return rows.map((row) => ({ value: row.value ?? null, count: row.count }));
}
