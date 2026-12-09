import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@getbroccoli/sdk";

import type { Database } from "./database";
import {
  type JournalCount,
  MigrationFailed,
  type MigrationOptions,
  type ModuleJournal,
} from "./migrationRun";

/** How long to wait before retrying a start that could not reach the database, e.g. while Postgres boots. */
const MIGRATION_RETRY_MS = 1_000;

/**
 * Retries while the database or migration lock is unavailable. Stops on cancellation or a failed
 * or incomplete journal. Returns each journal's count, core's first.
 */
export async function migrateBeforeServing(
  database: Database,
  journals: readonly ModuleJournal[],
  logger: Logger,
  options: MigrationOptions,
): Promise<JournalCount[]> {
  const moduleIds = journals.map(({ moduleId }) => moduleId);
  logger.info({ moduleIds }, "Migrating the database before serving");
  for (;;) {
    options.signal?.throwIfAborted();
    try {
      const counts = await database.migrate(journals, options);
      options.signal?.throwIfAborted();
      logger.info("Database migrations applied");
      return counts;
    } catch (error) {
      options.signal?.throwIfAborted();
      if (error instanceof MigrationFailed) {
        throw error;
      }
      logger.warn(
        { code: errorCode(error) },
        "Migrations could not connect or take their lock; retrying",
      );
    }
    await delay(MIGRATION_RETRY_MS, undefined, { signal: options.signal });
  }
}

/** A connection error's code, such as `ECONNREFUSED` or a SQLSTATE; never its message, which can name the host. */
function errorCode(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}
