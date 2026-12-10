import { fileURLToPath } from "node:url";

import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { bigint, pgSchema, text } from "drizzle-orm/pg-core";
import pg from "pg";

import { type JournalCount, MigrationFailed, sqlStateOf } from "./migrationFailure";
import { readJournalEntries, readLineage } from "./migrationLineage";
import {
  type FreshMigrationJournal,
  MIGRATIONS_SCHEMA,
  type MigrationJournal,
  migrateFreshPrepared,
  migratePrepared,
} from "./preparedMigrations";

export {
  type JournalCount,
  MigrationFailed,
  type MigrationFailureReason,
} from "./migrationFailure";

export const MIGRATION_LOCK_KEY = "broccoli.migrations";

/** The table, in the `drizzle` schema, that records core's own migrations. */
export const CORE_JOURNAL_TABLE = "__drizzle_migrations";

/** An optional module's journal with the module it belongs to, so a failure can name the module. */
export interface ModuleJournal {
  moduleId: string;
  journal: MigrationJournal;
}

/** How a migration run checks the history it finds. */
export interface MigrationOptions {
  /**
   * Refuses a recorded migration that differs from its journal entry. Only sandboxes check it:
   * live edits migrations in place before production.
   */
  checkLineage?: boolean;
  /** Verifies loaded live package journals before any migration can write. */
  strictModuleJournals?: readonly { moduleId: string }[];
  /** Trusted preparation applies these prepared package journals once, from an absent history. */
  freshPackageJournals?: ReadonlySet<MigrationJournal>;
  /** A fresh package journal whose table exists is migrated as an ordinary journal. */
  appliedPackageJournalsAllowed?: boolean;
  /** Loss of the live writer cancels supervised startup. */
  signal?: AbortSignal;
}

/** The table, in the `drizzle` schema, that records a sandbox database's own migrations. */
export const SANDBOX_JOURNAL_TABLE = "__sandbox_migrations";

/**
 * A sandbox database's own tables, such as its captured mail, applied right after core's and never
 * on live: `packages/api/drizzle-sandbox` from both `src/core/db` and `dist/core/db`.
 */
export const SANDBOX_JOURNAL: ModuleJournal = {
  moduleId: "sandbox",
  journal: {
    folder: new URL("../../../drizzle-sandbox", import.meta.url),
    table: SANDBOX_JOURNAL_TABLE,
  },
};

/** Core's own: `packages/api/drizzle` from both `src/core/db` and `dist/core/db`. */
export const CORE_JOURNAL = {
  folder: new URL("../../../drizzle/", import.meta.url),
  table: CORE_JOURNAL_TABLE,
} satisfies MigrationJournal;

/**
 * One migration run on a dedicated connection. It holds a session-level advisory
 * lock, so instances that start together migrate one after another; ending the
 * connection releases the lock and rolls back an unfinished migration.
 */
export class MigrationRun {
  readonly #client: pg.Client;
  readonly #connected: Promise<pg.Client>;
  #closing?: Promise<void>;

  constructor(config: pg.ClientConfig) {
    this.#client = new pg.Client(config);
    // Do not remove: without a listener, node-postgres emits an unhandled `error`
    // event when the connection drops mid-migration, and Node exits. The pending
    // query rejects as well, so `apply()` still reports the failure. Covered by the
    // "retries when the connection drops while waiting for the migration lock" e2e test.
    this.#client.on("error", () => {});
    this.#connected = this.#client.connect();
  }

  /**
   * Applies core's migrations, then each module journal's, in order, and checks each history is
   * complete before the next; a journal that fails or stays incomplete throws `MigrationFailed`.
   * Returns each journal's count, in that order.
   */
  async apply(
    journals: readonly ModuleJournal[],
    options: MigrationOptions = {},
  ): Promise<JournalCount[]> {
    const { signal } = options;
    const abort = () => {
      void this.abort().catch(() => {});
    };
    signal?.addEventListener("abort", abort, { once: true });
    try {
      signal?.throwIfAborted();
      await this.#connected;
      if (signal) {
        signal.throwIfAborted();
        // Let PostgreSQL notice the closed connection even while waiting for a lock.
        await this.#client.query("set client_connection_check_interval = '200ms'");
        signal.throwIfAborted();
      }
      await this.#client.query("select pg_advisory_lock(hashtext($1))", [MIGRATION_LOCK_KEY]);
      signal?.throwIfAborted();
      const db = drizzle({ client: this.#client });
      if (options.strictModuleJournals?.length) {
        const strict = new Set(options.strictModuleJournals.map(({ moduleId }) => moduleId));
        await checkLivePackageJournals(db, journals, strict);
      }
      const packageJournals =
        options.freshPackageJournals && options.appliedPackageJournalsAllowed
          ? await withoutAppliedJournals(db, journals, options.freshPackageJournals)
          : options.freshPackageJournals;
      const fresh = packageJournals
        ? await freshPackageJournals(db, journals, packageJournals)
        : [];
      const ordinary = journals.filter(({ journal }) => !packageJournals?.has(journal));
      const counts: JournalCount[] = [];
      for (const owned of [{ moduleId: undefined, journal: CORE_JOURNAL }, ...ordinary]) {
        try {
          signal?.throwIfAborted();
          counts.push(await migrateJournal(db, owned, options));
        } catch (error) {
          if (!(error instanceof MigrationFailed)) throw error;
          throw new MigrationFailed({ ...error, journals: counts }, error.cause);
        }
      }
      signal?.throwIfAborted();
      return [...counts, ...(await migrateFreshPrepared(db, fresh))];
    } finally {
      signal?.removeEventListener("abort", abort);
      await this.abort();
    }
  }

  /** Ends the connection, which makes a pending `apply()` reject. */
  abort(): Promise<void> {
    // node-postgres cannot end a client that is still connecting.
    return (this.#closing ??= this.#connected.catch(() => {}).then(() => this.#client.end()));
  }
}

async function checkLivePackageJournals(
  db: NodePgDatabase,
  journals: readonly ModuleJournal[],
  strict: ReadonlySet<string>,
) {
  await requireInstalledModuleJournals(db, journals);
  for (const owned of journals) {
    if (!strict.has(owned.moduleId)) continue;
    try {
      await checkRecordedLineage(db, owned, true);
    } catch (error) {
      if (error instanceof MigrationFailed) throw error;
      throw new MigrationFailed(
        {
          journal: owned.journal.table,
          moduleId: owned.moduleId,
          reason: "JOURNAL_APPLY_FAILED",
          sqlState: sqlStateOf(error),
        },
        error,
      );
    }
  }
}

async function withoutAppliedJournals(
  db: NodePgDatabase,
  journals: readonly ModuleJournal[],
  packageJournals: ReadonlySet<MigrationJournal>,
): Promise<Set<MigrationJournal>> {
  const fresh = new Set(packageJournals);
  for (const { journal } of journals) {
    if (fresh.has(journal) && (await journalExists(db, journal.table))) fresh.delete(journal);
  }
  return fresh;
}

/** Refuses any prior package journal before preparing a declared build. */
async function freshPackageJournals(
  db: NodePgDatabase,
  journals: readonly ModuleJournal[],
  packageJournals: ReadonlySet<MigrationJournal>,
): Promise<FreshMigrationJournal[]> {
  await requireInstalledModuleJournals(db, journals);
  const fresh: FreshMigrationJournal[] = [];
  for (const { moduleId, journal } of journals) {
    if (!packageJournals.has(journal)) continue;
    if (!journal.prepared || (await journalExists(db, journal.table))) {
      throw new MigrationFailed({
        journal: journal.table,
        moduleId,
        reason: "APPLIED_MIGRATION_DIFFERS",
      });
    }
    fresh.push({ moduleId, table: journal.table, prepared: journal.prepared });
  }
  return fresh;
}

/** Checks journal ownership before trusted sandbox preparation writes migrations. */
async function requireInstalledModuleJournals(
  db: NodePgDatabase,
  journals: readonly ModuleJournal[],
) {
  const owned = new Set([CORE_JOURNAL.table]);
  for (const { moduleId, journal } of journals) {
    const table = postgresName(journal.table);
    if (owned.has(table)) {
      throw new MigrationFailed({
        journal: journal.table,
        moduleId,
        reason: "APPLIED_MIGRATION_DIFFERS",
      });
    }
    owned.add(table);
  }
  // Time off can be absent from an image even when it ran earlier as a built-in.
  owned.add("__time_off_migrations");
  const { rows } = await db.execute<{ tablename: string }>(sql`
    select tablename from pg_catalog.pg_tables where schemaname = ${MIGRATIONS_SCHEMA}
  `);
  const missing = rows.find(({ tablename }) => !owned.has(tablename));
  if (missing) {
    throw new MigrationFailed({
      journal: missing.tablename,
      moduleId: undefined,
      reason: "APPLIED_MIGRATION_DIFFERS",
    });
  }
}

/** PostgreSQL truncates identifiers at 63 bytes, without splitting characters. */
export function postgresName(table: string): string {
  let name = "";
  for (const character of table) {
    if (Buffer.byteLength(name + character) > 63) break;
    name += character;
  }
  return name;
}

/** A journal and its module; core's has none. */
interface OwnedJournal {
  moduleId: string | undefined;
  journal: MigrationJournal;
}

/** Applies one journal and checks it is complete; any error in between stops start, naming its module. */
async function migrateJournal(
  db: NodePgDatabase & { $client: pg.Client },
  owned: OwnedJournal,
  { checkLineage = false }: MigrationOptions,
): Promise<JournalCount> {
  try {
    const { journal } = owned;
    if (checkLineage) await checkRecordedLineage(db, owned);
    if (journal.prepared) {
      await migratePrepared(db.$client, journal.table, journal.prepared);
    } else {
      await migrate(db, {
        migrationsFolder: fileURLToPath(journal.folder),
        migrationsTable: journal.table,
      });
    }
    return { journal: journal.table, applied: await checkComplete(db, owned) };
  } catch (error) {
    if (error instanceof MigrationFailed) {
      throw error;
    }
    const { moduleId, journal } = owned;
    const sqlState = sqlStateOf(error);
    const failure = {
      journal: journal.table,
      moduleId,
      reason: "JOURNAL_APPLY_FAILED" as const,
      sqlState,
      // The apply rolled back; a lost connection leaves the pending entries unknown.
      pendingTags: await unrecordedTags(db, owned).catch(() => []),
    };
    throw new MigrationFailed(failure, error);
  }
}

/**
 * Returns how many migrations the journal table records; throws for the first known entry it has
 * not recorded. Drizzle compares only with
 * the latest recorded row, so an earlier entry can be missing after a run that succeeded.
 */
async function checkComplete(db: NodePgDatabase, owned: OwnedJournal): Promise<number> {
  const recorded = await recordedTimes(db, owned.journal.table);
  const missing = unrecorded(await entriesOf(owned.journal), recorded);
  if (missing.length > 0) {
    throw new MigrationFailed({
      journal: owned.journal.table,
      moduleId: owned.moduleId,
      reason: "KNOWN_MIGRATION_NOT_APPLIED",
      missingTag: missing[0],
      pendingTags: missing,
    });
  }
  return recorded.length;
}

async function unrecordedTags(db: NodePgDatabase, { journal }: OwnedJournal): Promise<string[]> {
  const exists = await journalExists(db, journal.table);
  return unrecorded(await entriesOf(journal), exists ? await recordedTimes(db, journal.table) : []);
}

async function entriesOf(journal: MigrationJournal) {
  return journal.prepared ?? (await readJournalEntries(fileURLToPath(journal.folder)));
}

async function recordedTimes(db: NodePgDatabase, table: string) {
  const recorded = pgSchema(MIGRATIONS_SCHEMA).table(table, {
    createdAt: bigint("created_at", { mode: "number" }),
  });
  const rows = await db.select({ createdAt: recorded.createdAt }).from(recorded);
  return rows.map(({ createdAt }) => createdAt);
}

function unrecorded(entries: readonly { tag: string; when: number }[], recorded: unknown[]) {
  const applied = new Set(recorded);
  return entries.filter(({ when }) => !applied.has(when)).map(({ tag }) => tag);
}

/** Throws when a recorded row matches no journal entry by time and by the SHA-256 of its SQL, as Drizzle records them. */
async function checkRecordedLineage(
  db: NodePgDatabase,
  { moduleId, journal }: OwnedJournal,
  checkGaps = false,
): Promise<void> {
  if (!(await journalExists(db, journal.table))) return;
  const { entries, expected } = await readLineage({ moduleId, journal });
  const recorded = pgSchema(MIGRATIONS_SCHEMA).table(journal.table, {
    hash: text("hash"),
    createdAt: bigint("created_at", { mode: "number" }),
  });
  const rows = await db.select().from(recorded);
  if (rows.some(({ hash, createdAt }) => !expected.has(`${createdAt}:${hash}`))) {
    throw new MigrationFailed({
      journal: journal.table,
      moduleId,
      reason: "APPLIED_MIGRATION_DIFFERS",
    });
  }
  if (checkGaps) {
    const applied = new Set(rows.map(({ createdAt }) => createdAt));
    const latest = rows.reduce(
      (time, { createdAt }) => Math.max(time, createdAt ?? time),
      -Infinity,
    );
    const missing = entries.find(({ when }) => when <= latest && !applied.has(when));
    if (missing) {
      throw new MigrationFailed({
        journal: journal.table,
        moduleId,
        reason: "KNOWN_MIGRATION_NOT_APPLIED",
        missingTag: missing.tag,
      });
    }
  }
}

async function journalExists(db: NodePgDatabase, table: string): Promise<boolean> {
  const { rows } = await db.execute<{ found: boolean }>(
    sql`select pg_catalog.to_regclass(${MIGRATIONS_SCHEMA} || '.' || pg_catalog.quote_ident(${postgresName(table)})) is not null as found`,
  );
  return rows[0]!.found;
}
