import { fileURLToPath } from "node:url";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

export const MIGRATION_LOCK_KEY = "broccoli.migrations";

/** A module's own migrations: the folder drizzle-kit writes them to and the journal table, in the `drizzle` schema, that records them. */
export interface MigrationJournal {
  folder: URL;
  table: string;
}

/** Core's own: `packages/api/drizzle` from both `src/core/db` and `dist/core/db`. */
const CORE_JOURNAL: MigrationJournal = {
  folder: new URL("../../../drizzle", import.meta.url),
  table: "__drizzle_migrations",
};

/**
 * One migration run on a dedicated connection. It holds a session-level advisory
 * lock, so instances that start together migrate one after another; ending the
 * connection releases the lock and rolls back an unfinished migration.
 */
export class MigrationRun {
  readonly #client: pg.Client;
  readonly #connected: Promise<pg.Client>;

  constructor(config: pg.ClientConfig) {
    this.#client = new pg.Client(config);
    // Do not remove: without a listener, node-postgres emits an unhandled `error`
    // event when the connection drops mid-migration, and Node exits. The pending
    // query rejects as well, so `apply()` still reports the failure. Covered by the
    // "connection drops during migration" e2e test.
    this.#client.on("error", () => {});
    this.#connected = this.#client.connect();
  }

  /** Applies core's migrations, then each module journal's, in order. */
  async apply(journals: readonly MigrationJournal[]): Promise<void> {
    try {
      await this.#connected;
      await this.#client.query("select pg_advisory_lock(hashtext($1))", [MIGRATION_LOCK_KEY]);
      const db = drizzle({ client: this.#client });
      for (const { folder, table } of [CORE_JOURNAL, ...journals]) {
        await migrate(db, {
          migrationsFolder: fileURLToPath(folder),
          migrationsTable: table,
        }).catch((error: unknown) => {
          throw new Error(`Migrations of journal ${table} failed`, { cause: error });
        });
      }
    } finally {
      await this.#client.end();
    }
  }

  /** Ends the connection, which makes a pending `apply()` reject. */
  async abort(): Promise<void> {
    // node-postgres cannot end a client that is still connecting.
    await this.#connected.catch(() => {});
    await this.#client.end();
  }
}
