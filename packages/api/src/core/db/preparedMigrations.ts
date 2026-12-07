import { sql } from "drizzle-orm";
import { type NodePgDatabase, NodePgSession } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import type pg from "pg";

import { type JournalCount, MigrationFailed, sqlStateOf } from "./migrationFailure";

/** The schema Drizzle keeps its journal tables in. */
export const MIGRATIONS_SCHEMA = "drizzle";

export interface PreparedMigration {
  readonly tag: string;
  readonly when: number;
  readonly hash: string;
  readonly breakpoints: boolean;
  readonly sql: readonly string[];
}

/** A journal loaded from a built-in or legacy folder, or prepared from a verified archive. */
export type MigrationJournal = { table: string } & (
  { folder: URL; prepared?: never } | { folder?: never; prepared: readonly PreparedMigration[] }
);

/** Uses the existing locked client and Drizzle's migration application without reopening files. */
export function migratePrepared(
  client: pg.Client,
  table: string,
  prepared: readonly PreparedMigration[],
) {
  const dialect = new PgDialect();
  return dialect.migrate(
    prepared.map(({ when, hash, breakpoints, sql }) => ({
      folderMillis: when,
      hash,
      bps: breakpoints,
      sql: [...sql],
    })),
    new NodePgSession(client, dialect, undefined),
    { migrationsFolder: "", migrationsTable: table },
  );
}

export interface FreshMigrationJournal {
  moduleId: string;
  table: string;
  prepared: readonly PreparedMigration[];
}

/** Submits the prepared plan as one transaction, without selecting work from its history. */
export async function migrateFreshPrepared(
  db: NodePgDatabase & { $client: pg.Client },
  journals: readonly FreshMigrationJournal[],
): Promise<JournalCount[]> {
  let current = journals[0];
  if (!current) return [];
  const client = db.$client;
  try {
    await client.query("begin");
    const transaction = await transactionId(client);
    for (const journal of journals) {
      current = journal;
      const table = journalTable(journal.table);
      await db.execute(sql`
        create table ${table} (id serial primary key, hash text not null, created_at bigint)
      `);
    }
    for (const journal of journals) {
      current = journal;
      await submitFreshStatements(client, journal.prepared);
    }
    if ((await transactionId(client)) !== transaction) {
      throw new Error("Fresh package migration left its transaction");
    }
    // Record history only after the fixed plan has finished.
    for (const journal of journals) {
      current = journal;
      await recordFreshHistory(db, journal);
    }
    if (
      client.getTransactionStatus() !== "T" ||
      (await client.query("commit")).command !== "COMMIT"
    ) {
      throw new Error("Fresh package migration did not commit");
    }
    return journals.map(({ table, prepared }) => ({ journal: table, applied: prepared.length }));
  } catch (error) {
    // MigrationRun closes the dedicated client, rolling back any unfinished transaction.
    if (error instanceof MigrationFailed) throw error;
    throw new MigrationFailed(
      {
        journal: current.table,
        moduleId: current.moduleId,
        reason: "JOURNAL_APPLY_FAILED",
        sqlState: sqlStateOf(error),
      },
      error,
    );
  }
}

async function submitFreshStatements(
  client: pg.Client,
  prepared: readonly PreparedMigration[],
): Promise<void> {
  for (const { sql: statements } of prepared) {
    for (const statement of statements) {
      await client.query(statement);
      if (client.getTransactionStatus() !== "T") {
        throw new Error("Fresh package migration left its transaction");
      }
    }
  }
}

function journalTable(table: string) {
  return sql`${sql.identifier(MIGRATIONS_SCHEMA)}.${sql.identifier(table)}`;
}

async function transactionId(client: pg.Client): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    "select pg_catalog.pg_current_xact_id()::pg_catalog.text as id",
  );
  return rows[0]!.id;
}

async function recordFreshHistory(
  db: NodePgDatabase,
  { moduleId, table, prepared }: FreshMigrationJournal,
): Promise<void> {
  const name = journalTable(table);
  for (const { hash, when } of prepared) {
    await db.execute(sql`insert into ${name} (hash, created_at) values (${hash}, ${when})`);
  }
  const { rows } = await db.execute<{ hash: string; time: string }>(sql`
    select hash, created_at::pg_catalog.text as time from ${name} order by created_at
  `);
  if (
    rows.length !== prepared.length ||
    prepared.some(({ when, hash }, index) => {
      const row = rows[index];
      return row?.time !== String(when) || row.hash !== hash;
    })
  ) {
    throw new MigrationFailed({ journal: table, moduleId, reason: "APPLIED_MIGRATION_DIFFERS" });
  }
}
