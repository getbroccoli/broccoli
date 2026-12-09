import { eq, sql } from "drizzle-orm";
import type { Orm } from "@getbroccoli/sdk/db";
import { sandboxes, sandboxRuns } from "../../src/core/sandboxes";
import pg from "pg";

/** Opens a short-lived inspection connection, including when a later job must drop this database. */
export async function sandboxRows<Row extends pg.QueryResultRow = Record<string, unknown>>(
  databaseUrl: string,
  query: string,
  values: unknown[] = [],
): Promise<Row[]> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return (await client.query<Row>(query, values)).rows;
  } finally {
    await client.end();
  }
}

export async function sandboxRunState(orm: Orm, runId: string) {
  const [row] = await orm
    .select({
      sandboxId: sandboxes.id,
      preparedAt: sandboxes.preparedAt,
      state: sandboxRuns.state,
      endReason: sandboxRuns.endReason,
      endedAt: sandboxRuns.endedAt,
    })
    .from(sandboxRuns)
    .innerJoin(sandboxes, eq(sandboxes.id, sandboxRuns.sandboxId))
    .where(eq(sandboxRuns.id, runId));
  return row;
}

/** Every sandbox, run and queued job, for unchanged-state assertions. */
export async function sandboxStateSnapshot(orm: Orm) {
  return {
    sandboxes: await orm.select().from(sandboxes).orderBy(sandboxes.id),
    runs: await orm.select().from(sandboxRuns).orderBy(sandboxRuns.id),
    jobs: (await orm.execute(sql`select id, name, data from pgboss.job order by id`)).rows,
  };
}
