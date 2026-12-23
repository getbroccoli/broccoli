import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { and, inArray, sql } from "../db";
import { parseUuid } from "../uuid";
import type { RecordListArgs } from "./recordTypeRegistration";

/** Core owns the link table. The SDK needs only the columns that let it filter before pagination. */
export function labelConditions(
  id: AnyPgColumn,
  {
    recordType,
    anyOf,
    none,
    noneOf,
    mustHaveLabels,
    alsoAnyOf = [],
  }: NonNullable<RecordListArgs["labels"]>,
) {
  const links = sql`select record_id from record_labels where record_type = ${recordType}`;
  // An id that is no uuid names no label, and Postgres would refuse the whole query for it.
  const isOneOf = (ids: readonly string[]) =>
    inArray(
      sql`label_id`,
      ids.flatMap((labelId) => parseUuid(labelId) ?? []),
    );
  const hasAny = (ids: readonly string[]) => sql`${id}::text in (${links} and ${isOneOf(ids)})`;
  const hasNoneOf = (ids: readonly string[]) =>
    sql`${id}::text not in (${links} and ${isOneOf(ids)})`;
  const hasAnyLabel = sql`${id}::text in (${links})`;
  return and(
    none ? sql`${id}::text not in (${links})` : undefined,
    noneOf && noneOf.length > 0 ? hasNoneOf(noneOf) : undefined,
    anyOf
      ? hasAny(anyOf)
      : none || (noneOf !== undefined && !mustHaveLabels)
        ? undefined
        : hasAnyLabel,
    ...alsoAnyOf.map(hasAny),
  );
}
