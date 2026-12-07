import { z } from "zod";

import type { SandboxRunFailure } from "./sandboxValues";

/** A Postgres identifier, as a migration journal's table name is. */
const JOURNAL_NAME = /^[a-z_][a-z0-9_]{0,62}$/;
/** Core, Time off and a few module packages, with room to spare. */
const MAX_JOURNALS = 32;
/** Far more migrations than any journal holds. */
const MAX_APPLIED = 100_000;

/**
 * What a run's child reported of its release step: how many migrations each journal has applied,
 * and the journal whose applied history the build changed. Untrusted display data from candidate
 * code: live stores and shows it, and decides nothing from it.
 */
export const reportedMigrations = z.object({
  journals: z
    .array(
      z.object({
        journal: z.string().regex(JOURNAL_NAME),
        applied: z.number().int().min(0).max(MAX_APPLIED),
      }),
    )
    .max(MAX_JOURNALS)
    .optional(),
  differs: z.string().regex(JOURNAL_NAME).optional(),
});
export type ReportedMigrations = z.infer<typeof reportedMigrations>;

export const PACKAGE_BUDGET_GUIDANCE = {
  PLAN_TOO_LARGE:
    "The declared migration plan is too large. Reduce the migration SQL or select fewer module packages before starting again.",
  ARCHIVES_TOO_LARGE:
    "The module packages are too large together. Select fewer module packages before starting again.",
};
export type PackageBudgetRefusal = keyof typeof PACKAGE_BUDGET_GUIDANCE;

/** A run's `migrations`: the trusted outcome of its release step beside what the child reported. */
export type RunMigrations = {
  releaseStep: "APPLIED" | SandboxRunFailure;
  /** Set by live when fresh preparation refused the declared plan before opening the database. */
  migrationPlanTooLarge?: true;
  /** Set by live when the fresh build exceeds the unpacked archive limit. */
  packageArchivesTooLarge?: true;
} & ReportedMigrations;

/** What the caller should do after the release step, from its trusted outcome only. */
export function guidanceOf(migrations: RunMigrations | null): string | null {
  if (migrations?.migrationPlanTooLarge) return PACKAGE_BUDGET_GUIDANCE.PLAN_TOO_LARGE;
  if (migrations?.packageArchivesTooLarge) return PACKAGE_BUDGET_GUIDANCE.ARCHIVES_TOO_LARGE;
  return migrations?.releaseStep === "APPLIED_MIGRATION_DIFFERS" ? RESET_GUIDANCE : null;
}

const RESET_GUIDANCE =
  "This sandbox's database applied a migration this build changed or no longer has. Reset the sandbox with sandbox_reset; its data is replaced with fresh demo data.";
