import { sql } from "drizzle-orm";
import { ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { JobName, Jobs } from "@getbroccoli/sdk/jobs";

/**
 * The distinct values of `field` in the payloads of `name`'s jobs that may still run, queued,
 * waiting to retry or running, read in `tx`; none before the job runner first started, which
 * creates pg-boss's tables.
 */
export async function findPendingJobValues<Name extends JobName>(
  tx: Tx,
  name: Name,
  field: keyof Jobs[Name] & string,
): Promise<string[]> {
  const orm = ormOf(tx);
  const { rows: tables } = await orm.execute<{ exists: boolean }>(
    sql`select to_regclass('pgboss.job') is not null as exists`,
  );
  if (!tables[0]!.exists) return [];
  // pg-boss's own table, which no Drizzle schema describes.
  const { rows } = await orm.execute<{ value: string }>(
    sql`select distinct data ->> ${field} as value from pgboss.job
      where name = ${name} and state in ('created', 'retry', 'active')`,
  );
  return rows.map(({ value }) => value);
}
