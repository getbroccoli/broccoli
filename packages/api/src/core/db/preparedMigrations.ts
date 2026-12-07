import { NodePgSession } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import type pg from "pg";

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
