import { readFile } from "node:fs/promises";
import { getTableName, sql } from "drizzle-orm";
import { z } from "zod";
import type { Orm } from "@getbroccoli/sdk/db";

import { CORE_JOURNAL, MIGRATION_LOCK_KEY, MIGRATIONS_SCHEMA } from "../../db";
import { moduleBuilds } from "./moduleBuildsTable";

/**
 * Allows a missing release schema only when core's journal establishes the earlier checkpoint.
 * Startup reads `module_builds` before migrating, so a migration changing its columns adds a checkpoint here.
 */
export async function buildManifestInstalled(orm: Pick<Orm, "transaction">): Promise<boolean> {
  const { approvals, releases } = await coreReleaseMigrations();
  return orm.transaction(async (db) => {
    await db.execute(sql`set transaction isolation level read committed`);
    // Core migration and this read must agree about the installed columns during an upgrade.
    await db.execute(sql`select pg_advisory_xact_lock(hashtext(${MIGRATION_LOCK_KEY}))`);
    const table = getTableName(moduleBuilds);
    const ledgerTable = `${MIGRATIONS_SCHEMA}.${CORE_JOURNAL.table}`;
    const { rows } = await db.execute<{
      manifest: boolean;
      releaseColumn: boolean;
      ledger: boolean;
    }>(
      sql`
        select to_regclass(${table}) is not null as manifest,
               to_regclass(${ledgerTable}) is not null as ledger,
               exists (select 1 from pg_attribute where attrelid = to_regclass(${table})
                 and attname = 'activation_order' and not attisdropped) as "releaseColumn"
      `,
    );
    const state = rows[0]!;
    if (!state.ledger) {
      if (state.manifest) throw inconsistentSchema();
      return false;
    }
    const { rows: recorded } = await db.execute<{
      approvals: boolean;
      releases: boolean;
      afterApprovals: boolean;
      afterReleases: boolean;
    }>(sql`
      select coalesce(bool_or(created_at = ${approvals.when}), false) as approvals,
             coalesce(bool_or(created_at = ${releases.when}), false) as releases,
             coalesce(bool_or(created_at > ${approvals.when}), false) as "afterApprovals",
             coalesce(bool_or(created_at > ${releases.when}), false) as "afterReleases"
      from ${sql.identifier(MIGRATIONS_SCHEMA)}.${sql.identifier(CORE_JOURNAL.table)}
    `);
    const applied = recorded[0]!;
    if (
      state.manifest !== applied.approvals ||
      state.releaseColumn !== applied.releases ||
      (applied.afterApprovals && !applied.approvals) ||
      (applied.afterReleases && !applied.releases)
    ) {
      throw inconsistentSchema();
    }
    return applied.releases;
  });
}

async function coreReleaseMigrations() {
  const { entries } = journal.parse(
    JSON.parse(await readFile(new URL("meta/_journal.json", CORE_JOURNAL.folder), "utf8")),
  );
  const approvals = entries.find(({ tag }) => tag === "0048_module_build_approvals");
  const releases = entries.find(({ tag }) => tag === "0050_module_build_releases");
  if (!approvals || !releases) throw inconsistentSchema();
  return { approvals, releases };
}

function inconsistentSchema() {
  return new Error("Live build manifest schema is inconsistent.");
}

const journal = z.object({
  entries: z.array(z.object({ tag: z.string(), when: z.number().int() })),
});
