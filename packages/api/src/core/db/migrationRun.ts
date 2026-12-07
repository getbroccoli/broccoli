import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { bigint, pgSchema, text } from "drizzle-orm/pg-core";
import pg from "pg";

import { type MigrationJournal, migratePrepared } from "./preparedMigrations";

export const MIGRATION_LOCK_KEY = "broccoli.migrations";

/** The schema drizzle keeps its journal tables in. */
const MIGRATIONS_SCHEMA = "drizzle";

/** The table, in the `drizzle` schema, that records core's own migrations. */
export const CORE_JOURNAL_TABLE = "__drizzle_migrations";

/** An optional module's journal with the module it belongs to, so a failure can name the module. */
export interface ModuleJournal {
  moduleId: string;
  journal: MigrationJournal;
}

/** Why a journal stopped start. */
export type MigrationFailureReason =
  | "JOURNAL_APPLY_FAILED"
  | "KNOWN_MIGRATION_NOT_APPLIED"
  /** A recorded migration's hash or time differs from the build's journal entry. */
  | "APPLIED_MIGRATION_DIFFERS";

/** How a migration run checks the history it finds. */
export interface MigrationOptions {
  /**
   * Refuses a recorded migration that differs from its journal entry. Only sandboxes check it:
   * live edits migrations in place before production.
   */
  checkLineage?: boolean;
  /** For trusted sandbox preparation, check declared package journals before writing migrations. */
  strictModuleJournals?: ReadonlySet<string>;
}

/** What `MigrationFailed` reports; core's journal has no `moduleId`. */
export interface MigrationFailure {
  journal: string;
  moduleId: string | undefined;
  reason: MigrationFailureReason;
  /** The Postgres SQLSTATE of a failed apply, when the database reported one. */
  sqlState?: string;
  /** The first known entry an incomplete journal has not recorded. */
  missingTag?: string;
  /** The journals completed before this one, with their counts. */
  journals?: readonly JournalCount[];
}

/** How many migrations a journal table records once its step is done. */
export interface JournalCount {
  journal: string;
  applied: number;
}

/** A journal that failed or stayed incomplete: this start stops without retrying, naming its module. */
export class MigrationFailed extends Error implements MigrationFailure {
  readonly journal: string;
  readonly moduleId: string | undefined;
  readonly reason: MigrationFailureReason;
  readonly sqlState: string | undefined;
  readonly missingTag: string | undefined;
  readonly journals: readonly JournalCount[];

  constructor(failure: MigrationFailure, cause?: unknown) {
    super(failureMessage(failure), cause === undefined ? undefined : { cause });
    this.name = "MigrationFailed";
    this.journal = failure.journal;
    this.moduleId = failure.moduleId;
    this.reason = failure.reason;
    this.sqlState = failure.sqlState;
    this.missingTag = failure.missingTag;
    this.journals = failure.journals ?? [];
  }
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
const CORE_JOURNAL: MigrationJournal = {
  folder: new URL("../../../drizzle/", import.meta.url),
  table: CORE_JOURNAL_TABLE,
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
    try {
      await this.#connected;
      await this.#client.query("select pg_advisory_lock(hashtext($1))", [MIGRATION_LOCK_KEY]);
      const db = drizzle({ client: this.#client });
      if (options.strictModuleJournals) await requireInstalledModuleJournals(db, journals);
      for (const owned of journals) {
        if (options.strictModuleJournals?.has(owned.moduleId)) {
          await checkRecordedLineage(db, owned, true);
        }
      }
      const counts: JournalCount[] = [];
      for (const owned of [{ moduleId: undefined, journal: CORE_JOURNAL }, ...journals]) {
        try {
          counts.push(await migrateJournal(db, owned, options));
        } catch (error) {
          if (!(error instanceof MigrationFailed)) throw error;
          throw new MigrationFailed({ ...error, journals: counts }, error.cause);
        }
      }
      return counts;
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
    const failure: MigrationFailure = {
      journal: journal.table,
      moduleId,
      reason: "JOURNAL_APPLY_FAILED",
      sqlState,
    };
    throw new MigrationFailed(failure, error);
  }
}

/**
 * Returns how many migrations the journal table records; throws for the first known entry it has
 * not recorded. Drizzle compares only with
 * the latest recorded row, so an earlier entry can be missing after a run that succeeded.
 */
async function checkComplete(
  db: NodePgDatabase,
  { moduleId, journal }: OwnedJournal,
): Promise<number> {
  const entries = journal.prepared ?? (await readJournalEntries(fileURLToPath(journal.folder)));
  const recorded = pgSchema(MIGRATIONS_SCHEMA).table(journal.table, {
    createdAt: bigint("created_at", { mode: "number" }),
  });
  const rows = await db.select({ createdAt: recorded.createdAt }).from(recorded);
  const applied = new Set(rows.map(({ createdAt }) => createdAt));
  const missing = entries.find(({ when }) => !applied.has(when));
  if (missing) {
    throw new MigrationFailed({
      journal: journal.table,
      moduleId,
      reason: "KNOWN_MIGRATION_NOT_APPLIED",
      missingTag: missing.tag,
    });
  }
  return rows.length;
}

/** Throws when a recorded row matches no journal entry by time and by the SHA-256 of its SQL, as Drizzle records them. */
async function checkRecordedLineage(
  db: NodePgDatabase,
  { moduleId, journal }: OwnedJournal,
  checkGaps = false,
): Promise<void> {
  const exists = await db.execute<{ found: string | null }>(
    sql`select to_regclass(${MIGRATIONS_SCHEMA} || '.' || quote_ident(${postgresName(journal.table)})) as found`,
  );
  if (exists.rows[0]?.found === null) {
    if (checkGaps) await readLineage({ moduleId, journal });
    return;
  }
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
  if (checkGaps && rows.length) {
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

async function readLineage({ moduleId, journal }: OwnedJournal) {
  if (journal.prepared) {
    return {
      entries: journal.prepared,
      expected: new Set(journal.prepared.map(({ when, hash }) => `${when}:${hash}`)),
    };
  }
  try {
    const folder = fileURLToPath(journal.folder);
    const entries = await readJournalEntries(folder);
    const expected = new Set<string>();
    for (const { tag, when } of entries) {
      const migrationSql = await readFile(join(folder, `${tag}.sql`), "utf8");
      expected.add(`${when}:${createHash("sha256").update(migrationSql).digest("hex")}`);
    }
    return { entries, expected };
  } catch (error) {
    throw new MigrationFailed(
      { journal: journal.table, moduleId, reason: "JOURNAL_APPLY_FAILED" },
      error,
    );
  }
}

async function readJournalEntries(folder: string): Promise<{ tag: string; when: number }[]> {
  const file = join(folder, "meta", "_journal.json");
  const { entries } = JSON.parse(await readFile(file, "utf8")) as {
    entries: { tag: string; when: number }[];
  };
  return entries;
}

/** The SQLSTATE Postgres reported, wherever it sits in the cause chain. */
function sqlStateOf(error: unknown): string | undefined {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if (cause instanceof pg.DatabaseError) {
      return cause.code;
    }
  }
  return undefined;
}

function failureMessage({ moduleId, reason, missingTag }: MigrationFailure): string {
  const subject = moduleId === undefined ? "Core migrations" : `Migrations of module ${moduleId}`;
  switch (reason) {
    case "JOURNAL_APPLY_FAILED":
      return `${subject} failed`;
    case "KNOWN_MIGRATION_NOT_APPLIED":
      return `${subject} are incomplete; ${missingTag} is not applied`;
    case "APPLIED_MIGRATION_DIFFERS":
      return `${subject} differ from the build's; reset the sandbox`;
  }
}
