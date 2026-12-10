import { constants } from "node:fs";
import { open, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Logger } from "@getbroccoli/sdk";

import { APPLIED_MIGRATION_DIFFERS_EXIT_CODE, type JournalCount, MigrationFailed } from "../../db";
import {
  MAX_REFUSAL_PROBLEM,
  MAX_REFUSAL_PROBLEMS,
  reportedMigrations,
  type ReportedMigrations,
  type SandboxRunFailure,
} from "../domain";
import type { ChildExit } from "./childLauncher";

/** The child's account of its release step, in its run folder, which the runner passes on to live. */
const RELEASE_STEP_FILE = "release-step.json";
/** As much as a state report carries. */
const MAX_RELEASE_STEP_BYTES = 16_384;

/**
 * Runs the child's release step and writes its counts, and the journal whose applied history
 * changed, to `<dataDir>/release-step.json`; a failed step still throws. The report is display
 * data, so a failed write only warns.
 */
export async function recordReleaseStep(
  dataDir: string,
  step: Promise<JournalCount[]>,
  logger: Logger,
): Promise<void> {
  const write = (report: ReportedMigrations) => writeReport(dataDir, report, logger);
  try {
    await write({ journals: await step });
  } catch (error) {
    if (error instanceof MigrationFailed) {
      await write({
        journals: [...error.journals],
        ...(error.reason === "APPLIED_MIGRATION_DIFFERS" ? { differs: error.journal } : {}),
      });
    }
    throw error;
  }
}

/**
 * Writes the module package a sandbox's start refused, before any release step, to the same report;
 * the start checks' problems are cut to what the report carries, then keep only printable characters.
 */
export function recordRefusedPackage(
  dataDir: string,
  { problems, ...refusal }: { moduleId: string; reason: string; problems?: readonly string[] },
  logger: Logger,
): Promise<void> {
  // shortcut: problems past the tenth are dropped; report their count if agents need it.
  const refusedPackage =
    problems === undefined
      ? refusal
      : {
          ...refusal,
          problems: problems
            .slice(0, MAX_REFUSAL_PROBLEMS)
            .map((problem) => printable(problem.slice(0, MAX_REFUSAL_PROBLEM))),
        };
  return writeReport(dataDir, { refusedPackage }, logger);
}

/** Without control, format or lone surrogate characters, which JSON writes as six bytes and jsonb may refuse. */
function printable(text: string): string {
  return text.replace(/\p{C}/gu, "");
}

function writeReport(dataDir: string, report: ReportedMigrations, logger: Logger): Promise<void> {
  return writeFile(join(dataDir, RELEASE_STEP_FILE), JSON.stringify(report), { mode: 0o600 }).catch(
    (error: unknown) =>
      logger.warn(
        { code: (error as NodeJS.ErrnoException).code },
        "Release-step report not written",
      ),
  );
}

/**
 * The runner's read of the child's file: only a regular file of at most 16 KiB that parses exactly,
 * opened without following links or waiting; anything else is no report.
 */
export async function readReleaseStep(runFolder: string): Promise<ReportedMigrations> {
  const file = await open(
    join(runFolder, RELEASE_STEP_FILE),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  ).catch(() => null);
  if (!file) return {};
  try {
    if (!(await file.stat()).isFile()) return {};
    const buffer = Buffer.alloc(MAX_RELEASE_STEP_BYTES + 1);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    if (bytesRead > MAX_RELEASE_STEP_BYTES) return {};
    const parsed = reportedMigrations.strict().safeParse(parseJson(buffer.subarray(0, bytesRead)));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  } finally {
    await file.close();
  }
}

/** The failure kind of a child that exited before it was ready, which only its exit code tells. */
export function failureOf(exit: ChildExit | undefined): SandboxRunFailure {
  return exit?.code === APPLIED_MIGRATION_DIFFERS_EXIT_CODE
    ? "APPLIED_MIGRATION_DIFFERS"
    : "START_FAILED";
}

function parseJson(bytes: Buffer): unknown {
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    return null;
  }
}
