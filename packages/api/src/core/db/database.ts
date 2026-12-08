import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { Logger } from "@broccoli/sdk";
import type { Orm } from "@broccoli/sdk/db";

import {
  type JournalCount,
  type MigrationOptions,
  MigrationRun,
  type ModuleJournal,
} from "./migrationRun";

const CONNECTION_TIMEOUT_MS = 5_000;
const CONNECTION_CHECK_TIMEOUT_MS = 2_000;

/**
 * node-postgres honours `query_timeout` per query, but its types omit it. On timeout
 * the pool discards the connection, so a stalled socket cannot stay checked out.
 */
const CONNECTION_CHECK_QUERY = {
  text: "select 1",
  query_timeout: CONNECTION_CHECK_TIMEOUT_MS,
};

/** Owns one shared pg.Pool for application queries; close releases its connections. */
export interface Database {
  orm: Orm;
  /**
   * Applies pending migrations, core's then the journals', and checks each history is complete;
   * throws `MigrationFailed` naming the module. Safe to call from several instances at once.
   * Returns each journal's count, core's first.
   */
  migrate(journals: readonly ModuleJournal[], options?: MigrationOptions): Promise<JournalCount[]>;
  /** Resolves when the database answers a query within a short timeout. */
  checkConnection(): Promise<void>;
  /** Closes all connections and aborts a migration that is still running. */
  close(): Promise<void>;
}

/** `maxConnections` caps the application pool; node-postgres's default is 10. */
export function connectDatabase(
  url: string,
  logger: Logger,
  { maxConnections }: { maxConnections?: number } = {},
): Database {
  const connection = {
    connectionString: url,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  };
  const pool = new pg.Pool({ ...connection, max: maxConnections });
  pool.on("error", (error) => {
    logger.warn({ err: error }, "Idle database connection failed");
  });
  let migration: MigrationRun | undefined;

  return {
    orm: drizzle({ client: pool }),
    migrate: async (journals, options) => {
      options?.signal?.throwIfAborted();
      migration = new MigrationRun(connection);
      try {
        return await migration.apply(journals, options);
      } finally {
        migration = undefined;
      }
    },
    checkConnection: async () => {
      await pool.query(CONNECTION_CHECK_QUERY);
    },
    close: async () => {
      try {
        await migration?.abort();
      } finally {
        await pool.end();
      }
    },
  };
}
