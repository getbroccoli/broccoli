import { z } from "zod";

import { isStaticAppPagePath, moduleIdSchema } from "../../../utils";
import type { SandboxRunFailure } from "./sandboxValues";

/** A Postgres identifier, as a migration journal's table name is. */
const JOURNAL_NAME = /^[a-z_][a-z0-9_]{0,62}$/;
/** Core, Time off and a few module packages, with room to spare. */
const MAX_JOURNALS = 32;
/** Far more migrations than any journal holds. */
const MAX_APPLIED = 100_000;
/** The bound on a refused package's identifier in a child report. */
const REFUSED_MODULE_ID = /^[\w.-]{1,128}$/;
/** A start refusal's reason, such as `SERVER_ENTRY_INVALID`. */
const REFUSAL_REASON = /^[A-Z_]{1,64}$/;
/** As much of each start check's problem, and as many problems, as a report carries within 16 KiB. */
export const MAX_REFUSAL_PROBLEM = 300;
export const MAX_REFUSAL_PROBLEMS = 10;

/** What a preview's start reports of its app menu, each code fixed so no candidate text travels. */
export const APP_MENU_WARNING_CODES = [
  "APP_MENU_ICON_MISSING",
  "APP_MENU_LABEL_REPEATED",
  "APP_MENU_ICON_REPEATED",
] as const;

/** The most app menu warnings a report carries. */
export const MAX_APP_MENU_WARNINGS = 10;

/** One thing a start reports about the app menu it runs, named by checked ids and a fixed code. */
export const appMenuWarningSchema = z.strictObject({
  code: z.enum(APP_MENU_WARNING_CODES),
  moduleId: moduleIdSchema,
  path: z.string().refine(isStaticAppPagePath),
});
export type AppMenuWarning = z.infer<typeof appMenuWarningSchema>;

export const appMenuWarningsSchema = z.array(appMenuWarningSchema).max(MAX_APP_MENU_WARNINGS);

/**
 * What a run's child reported of its release step: how many migrations each journal has applied,
 * the journal whose applied history the build changed, the module package its start refused, and
 * what a preview's start warns of its app menu.
 * Untrusted display data from candidate code: live stores and shows it, and decides nothing from it.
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
  warnings: appMenuWarningsSchema.optional(),
  refusedPackage: z
    .strictObject({
      moduleId: z.string().regex(REFUSED_MODULE_ID),
      reason: z.string().regex(REFUSAL_REASON),
      /** The start checks' problems, which name only what the packages declare. */
      problems: z
        .array(
          z
            .string()
            .max(MAX_REFUSAL_PROBLEM)
            // jsonb refuses a NUL or a lone surrogate, so live could not store the run's failure.
            .regex(/^\P{C}*$/u),
        )
        .min(1)
        .max(MAX_REFUSAL_PROBLEMS)
        .optional(),
    })
    .optional(),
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

/** What the caller should do after the release step. */
export function guidanceOf(migrations: RunMigrations | null): string | null {
  if (migrations?.migrationPlanTooLarge) return PACKAGE_BUDGET_GUIDANCE.PLAN_TOO_LARGE;
  if (migrations?.packageArchivesTooLarge) return PACKAGE_BUDGET_GUIDANCE.ARCHIVES_TOO_LARGE;
  return migrations?.refusedPackage ? refusedPackageGuidance(migrations.refusedPackage) : null;
}

function refusedPackageGuidance({
  moduleId,
  reason,
  problems,
}: NonNullable<ReportedMigrations["refusedPackage"]>) {
  const hint =
    problems !== undefined
      ? ` ${problems.join(" ")}`
      : reason === "SERVER_ENTRY_INVALID"
        ? " Importing its server entry threw, or its default export is not a module definition: import the entry with Node to see the error."
        : "";
  return `The sandbox refused the module package ${moduleId} at start (${reason}).${hint} Fix the package, upload it again and start the sandbox with it.`;
}
