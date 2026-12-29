import { type Orm, sql } from "@getbroccoli/sdk/db";
import type { RecordType } from "@getbroccoli/sdk/records";

import { recordHistory } from "./recordHistoryTable";

/** Every value, old or new, that these records' history lines give any of these fields. */
export async function findHistoryValues(
  orm: Orm,
  {
    recordType,
    recordIds,
    fields,
  }: { recordType: RecordType; recordIds: readonly string[]; fields: readonly string[] },
): Promise<string[]> {
  // The query builder cannot look inside a jsonb array (RULE67); parameters only.
  const { rows } = await orm.execute<{ held: string }>(sql`
    select distinct given.held
    from ${recordHistory},
      jsonb_array_elements(${recordHistory.changes}) as change,
      unnest(array[change ->> 'oldValue', change ->> 'newValue']) as given(held)
    where ${recordHistory.recordType} = ${recordType}
      and ${recordHistory.recordId} = any(${sql.param([...recordIds])}::text[])
      and change ->> 'field' = any(${sql.param([...fields])}::text[])
      and given.held is not null`);
  return rows.map(({ held }) => held);
}
