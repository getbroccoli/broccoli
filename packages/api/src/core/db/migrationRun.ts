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

/** An optional module's journal with the module it belongs to, so a failure can name the module. */
export interface ModuleJournal {
  moduleId: string;
  journal: MigrationJournal;
}

/** Why a journal stopped start. */
export type MigrationFailureReason = "JOURNAL_APPLY_FAILED" | "KNOWN_MIGRATION_NOT_APPLIED";

/** What `MigrationFailed` reports; core's journal has no `moduleId`. */
export interface MigrationFailure {
  journal: string;
  moduleId: string | undefined;
  reason: MigrationFailureReason;
  /** The Postgres SQLSTATE of a failed apply, when the database reported one. */
  sqlState?: string;
  /** The first known entry an incomplete journal has not recorded. */
  missingTag?: string;
}

/** A journal that failed or stayed incomplete: start stops, naming its module. Retrying cannot help. */
export class MigrationFailed extends Error implements MigrationFailure {
  readonly journal: string;
  readonly moduleId: string | undefined;
  readonly reason: MigrationFailureReason;
  readonly sqlState: string | undefined;
  readonly missingTag: string | undefined;

  constructor(failure: MigrationFailure, cause?: unknown) {
    super(failureMessage(failure), cause === undefined ? undefined : { cause });
    this.name = "MigrationFailed";
    this.journal = failure.journal;
    this.moduleId = failure.moduleId;
    this.reason = failure.reason;
    this.sqlState = failure.sqlState;
    this.missingTag = failure.missingTag;
  }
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
  async apply(journals: readonly ModuleJournal[]): Promise<void> {
    try {
      await this.#connected;
      await this.#client.query("select pg_advisory_lock(hashtext($1))", [MIGRATION_LOCK_KEY]);
      const db = drizzle({ client: this.#client });
      for (const { folder, table } of [CORE_JOURNAL, ...journals.map(({ journal }) => journal)]) {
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

function failureMessage({ moduleId, reason, missingTag }: MigrationFailure): string {
  const subject = moduleId === undefined ? "Core migrations" : `Migrations of module ${moduleId}`;
  return reason === "JOURNAL_APPLY_FAILED"
    ? `${subject} failed`
    : `${subject} are incomplete; ${missingTag} is not applied`;
}
