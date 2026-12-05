import type { MigrationFailureReason } from "./migrationRun";

/** The exit status of a start stopped by a sandbox's differing migrations, so its runner can tell it apart. */
export const APPLIED_MIGRATION_DIFFERS_EXIT_CODE = 3;

/** The exit status of a start stopped by `reason`: 3 for differing migrations, 1 for any other. */
export function migrationExitCode(reason: MigrationFailureReason): number {
  return reason === "APPLIED_MIGRATION_DIFFERS" ? APPLIED_MIGRATION_DIFFERS_EXIT_CODE : 1;
}
