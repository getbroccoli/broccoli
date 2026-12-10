import type { StudioQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

type Failure = Pick<
  NonNullable<NonNullable<StudioQuery["sandboxes"]>["lastPublishAttempt"]>,
  "failure" | "failedMigration"
>;

/** What failed after Broccoli switched to the new version: the module's unapplied migrations, never guessing one of several. */
export function releaseFailureText({ failure, failedMigration }: Failure): string | null {
  if (!failure) return null;
  if (failure !== "MIGRATION_FAILED") return t("studio.release.failure.start");
  if (!failedMigration) return t("studio.release.failure.unknownMigration");
  const module = failedMigration.moduleId ?? t("studio.release.failure.broccoli");
  const [first, ...others] = failedMigration.migrations;
  if (!first) return t("studio.release.failure.unnamedMigrations", { module });
  if (others.length === 0) {
    return t("studio.release.failure.migration", { module, migration: first });
  }
  const migrations = failedMigration.migrations.join(", ");
  return t("studio.release.failure.migrations", { module, migrations });
}
