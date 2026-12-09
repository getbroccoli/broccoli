import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, OrmTransaction } from "@getbroccoli/sdk/db";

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

/** Reads one snapshot on the existing pool, discarding a connection if its deadline expires. */
export async function readOnlySnapshot<T>(
  orm: Orm,
  signal: AbortSignal,
  read: (tx: OrmTransaction) => Promise<T>,
): Promise<T> {
  const { $client: pool } = orm as Orm & { $client?: pg.Pool };
  if (!(pool instanceof pg.Pool)) throw new Error("A live database pool is required.");
  signal.throwIfAborted();
  const client = await pool.connect();
  let discarded = false;
  const discard = () => {
    if (discarded) return;
    discarded = true;
    client.release(true);
  };
  // A checked-out client has no pool error handler until it is released.
  client.on("error", discard);
  signal.addEventListener("abort", discard, { once: true });
  try {
    signal.throwIfAborted();
    const result = await drizzle({ client }).transaction(read, {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    });
    signal.throwIfAborted();
    return result;
  } finally {
    signal.removeEventListener("abort", discard);
    if (!discarded) client.release();
    client.off("error", discard);
  }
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
