import { fileURLToPath } from "node:url";

import { sql } from "drizzle-orm";
import { bigint, pgSchema } from "drizzle-orm/pg-core";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { readJournalEntries } from "./migrationLineage";
import { CORE_JOURNAL } from "./migrationRun";
import { MIGRATIONS_SCHEMA } from "./preparedMigrations";

/** Whether core's migration journal has entries its table has not recorded yet. */
export async function coreJournalHasPending(db: Orm | Tx): Promise<boolean> {
  const entries = await readJournalEntries(fileURLToPath(CORE_JOURNAL.folder));
  if (entries.length === 0) return false;
  const orm = ormOf(db);
  const { rows } = await orm.execute<{ found: boolean }>(sql`
    select pg_catalog.to_regclass(${`${MIGRATIONS_SCHEMA}.${CORE_JOURNAL.table}`}) is not null as found`);
  if (rows[0]?.found !== true) return true;
  const recorded = pgSchema(MIGRATIONS_SCHEMA).table(CORE_JOURNAL.table, {
    createdAt: bigint("created_at", { mode: "number" }),
  });
  const applied = new Set(
    (await orm.select({ createdAt: recorded.createdAt }).from(recorded)).map(
      ({ createdAt }) => createdAt,
    ),
  );
  return entries.some(({ when }) => !applied.has(when));
}
