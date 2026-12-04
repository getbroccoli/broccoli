import { sql } from "drizzle-orm";
import { ormOf, type Tx } from "@broccoli/sdk/db";
import type { JobName, Jobs } from "@broccoli/sdk/jobs";

/**
 * The payloads of `name`'s jobs that may still run, queued, waiting to retry or running, read in
 * `tx`; none before the job runner first started, which creates pg-boss's tables.
 */
export async function findPendingJobs<Name extends JobName>(
  tx: Tx,
  name: Name,
): Promise<Jobs[Name][]> {
  const orm = ormOf(tx);
  const { rows: tables } = await orm.execute<{ exists: boolean }>(
    sql`select to_regclass('pgboss.job') is not null as exists`,
  );
  if (!tables[0]!.exists) return [];
  // pg-boss's own table, which no Drizzle schema describes.
  const { rows } = await orm.execute<{ data: Jobs[Name] }>(
    sql`select data from pgboss.job where name = ${name} and state in ('created', 'retry', 'active')`,
  );
  return rows.map(({ data }) => data);
}
