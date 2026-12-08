import { z } from "zod";

import { MigrationFailed } from "../../db";

/** Module IDs, journal tables and migration tags are short plain names. */
const MIGRATION_NAME = /^[\w.-]{1,128}$/;
/** Enough to name a module's pending journal entries, while keeping the stored row small. */
const MAX_FAILED_MIGRATIONS = 20;

/** Why a release failed after activation; live was then put back to its previous build. */
export const RELEASE_FAILURES = ["MIGRATION_FAILED", "START_FAILED", "START_INTERRUPTED"] as const;

export type ReleaseFailure = (typeof RELEASE_FAILURES)[number];

/** Identifiers only: never SQL, paths or error messages, which may carry live's data. */
export const failedMigration = z.strictObject({
  moduleId: z.string().regex(MIGRATION_NAME).nullable(),
  journal: z.string().regex(MIGRATION_NAME),
  migrations: z.array(z.string().regex(MIGRATION_NAME)).max(MAX_FAILED_MIGRATIONS),
  sqlState: z
    .string()
    .regex(/^[0-9A-Z]{5}$/)
    .nullable(),
});

export type FailedMigration = z.infer<typeof failedMigration>;

export interface RecordedReleaseFailure {
  failure: ReleaseFailure;
  failedMigration: FailedMigration | null;
}

/** The bounded failure a release's start records: which journal failed, and the entries it did not apply. */
export function releaseFailureOf(error: unknown): RecordedReleaseFailure {
  if (!(error instanceof MigrationFailed))
    return { failure: "START_FAILED", failedMigration: null };
  const migration = failedMigration.safeParse({
    moduleId: error.moduleId ?? null,
    journal: error.journal,
    migrations: error.pendingTags
      .filter((tag) => MIGRATION_NAME.test(tag))
      .slice(0, MAX_FAILED_MIGRATIONS),
    sqlState: error.sqlState ?? null,
  });
  return {
    failure: "MIGRATION_FAILED",
    failedMigration: migration.success ? migration.data : null,
  };
}
