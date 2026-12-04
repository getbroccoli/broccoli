import { randomUUID } from "node:crypto";
import { ApplicationError, type Logger } from "@broccoli/sdk";
import { dateInLondon } from "@broccoli/sdk/dates";
import type { ManualLayout } from "@broccoli/sdk/processes";
import type { RecordType, RecordTypeRegistry } from "@broccoli/sdk/records";
import type { SecurityContext, SignedInUser } from "@broccoli/sdk/security";
import type { PageSpec } from "@broccoli/web-sdk/pages";

import { createRecordPortService } from "../../records";
import {
  type CheckedManualProcess,
  type CheckedPageStep,
  createScreenRuns,
  type OpenVisit,
  type ResultOutcome,
  withToday,
} from "../domain";

/** Opens the manual processes modules declare as screen runs, which store nothing. */
export interface ManualProcessService {
  /** The manual processes a signed-in person may start in the app, by menu position. */
  listManualProcesses: (ctx: SecurityContext) => ManualProcess[];
  /**
   * Opens a screen run of the process for the signed-in person at its first page, about the record
   * when one is named. NOT_FOUND for a process the build does not run, a record the person cannot
   * read, or a record named for a process whose links name none.
   */
  startScreenRun: (ctx: SecurityContext, start: ScreenRunStart) => Promise<OpenedScreenRun>;
  /**
   * Gives the open visit of the signed-in person's screen run a result, with the values its step
   * reads from the page's state, and returns the run at the next step's page, or the id of the run
   * the result ended. NOT_FOUND for a run gone or someone else's; CONFLICT for a visit no longer
   * open or a run that would pass its visit or value limit; INVALID_INPUT for a result the step does not offer or a value
   * that is not an id of its record type.
   */
  submitScreenRunResult: (ctx: SecurityContext, given: ScreenRunResult) => ScreenRunMove;
  /** Drops the signed-in person's screen run and returns its id; NOT_FOUND when gone or someone else's. */
  closeScreenRun: (ctx: SecurityContext, id: string) => { closedScreenRunId: string };
}

/** A manual process as the app menu and its link see it. */
export interface ManualProcess {
  /** `<moduleId>/<key>`. */
  id: string;
  moduleId: string;
  key: string;
  menu: { label: string; position: number } | null;
  layout: ManualLayout;
}

/** Which process to open, and the record it is about, if any. */
export interface ScreenRunStart {
  moduleId: string;
  processKey: string;
  recordId: string | null;
}

/** An open screen run and the page its open visit shows, with the state the page starts with. */
export interface OpenedScreenRun {
  id: string;
  process: ManualProcess;
  page: { visit: number; stepKey: string; title: string; specJson: PageSpec; stateJson: unknown };
}

/** A result for a screen run's visit, with the page's state when it was given. */
export interface ScreenRunResult {
  screenRunId: string;
  visit: number;
  result: string;
  state: unknown;
}

/** Where a result took the run: the next page, or the end of the run. */
export type ScreenRunMove =
  | { screenRun: OpenedScreenRun; endedScreenRunId: null }
  | { screenRun: null; endedScreenRunId: string };

export interface ManualProcessServiceDependencies {
  /** The manual processes of the build's modules, as startup checked them. */
  processes: readonly CheckedManualProcess[];
  /** Every registered record type, read on each start: a subject is read through its record port. */
  recordTypes: () => RecordTypeRegistry;
  logger: Logger;
  /** The clock: when a screen run goes idle, and today in London for its pages. */
  now?: () => Date;
  newId?: () => string;
}

export function createManualProcessService({
  processes,
  recordTypes,
  logger,
  now = () => new Date(),
  newId = randomUUID,
}: ManualProcessServiceDependencies): ManualProcessService {
  const byId = new Map(processes.map((process) => [idOf(process), process]));
  const menuOrder = [...processes].sort(byMenuPosition).map(manualProcessOf);
  // Each checked step belongs to one process: a visit's step names the run's process.
  const processOf = new Map<CheckedPageStep, CheckedManualProcess>(
    processes.flatMap((process) => process.steps.map((step) => [step, process] as const)),
  );
  const screenRuns = createScreenRuns({
    now,
    newId,
    canonicalId: (recordType, id) =>
      recordTypes()[recordType as RecordType]?.canonicalId(id) ?? null,
  });
  const opened = (visit: OpenVisit): OpenedScreenRun => ({
    id: visit.screenRunId,
    process: manualProcessOf(processOf.get(visit.step)!),
    page: {
      visit: visit.number,
      stepKey: visit.step.key,
      title: visit.step.page.title,
      specJson: withToday(visit.step.page.spec, dateInLondon(now())),
      stateJson: visit.state,
    },
  });
  return {
    listManualProcesses: (ctx) => {
      signedInUserId(ctx);
      return menuOrder;
    },
    startScreenRun: async (ctx, start) => {
      const userId = signedInUserId(ctx);
      const process = byId.get(`${start.moduleId}/${start.processKey}`);
      const subject = process && (await readableSubject(ctx, process, start.recordId, recordTypes));
      if (!process || subject === undefined) {
        // Only ids the build declares: the caller's own text stays out of the logs.
        const found = process && { moduleId: process.moduleId, processKey: process.key };
        logger.info(
          { ...found, outcome: process ? "subject_not_found" : "process_not_found" },
          "Screen run refused",
        );
        throw new ApplicationError("NOT_FOUND", "There is no such process.");
      }
      const starter = { userId, employeeId: signedInUser(ctx).employeeId };
      const visit = screenRuns.start(starter, process.steps, subject?.recordId ?? null);
      logger.info(
        {
          screenRunId: visit.screenRunId,
          moduleId: process.moduleId,
          processKey: process.key,
          stepKey: visit.step.key,
          userId,
          recordType: subject?.recordType,
        },
        "Screen run started",
      );
      return opened(visit);
    },
    submitScreenRunResult: (ctx, { screenRunId, visit, result, state }) => {
      const moved = screenRuns.giveResult(signedInUserId(ctx), screenRunId, {
        visit,
        result,
        state,
      });
      switch (moved.outcome) {
        case "visit_opened":
          logger.info(
            { screenRunId, visit, result, nextStepKey: moved.visit.step.key },
            "Screen run result given",
          );
          return { screenRun: opened(moved.visit), endedScreenRunId: null };
        case "screen_run_ended":
          logger.info(
            { screenRunId, visit, result, outcome: moved.outcome },
            "Screen run result given",
          );
          return { screenRun: null, endedScreenRunId: screenRunId };
        default:
          throw refusedResult(moved, screenRunId, visit, logger);
      }
    },
    closeScreenRun: (ctx, id) => {
      if (!screenRuns.close(signedInUserId(ctx), id)) {
        logger.info({ outcome: "screen_run_not_found" }, "Screen run not closed");
        throw new ApplicationError("NOT_FOUND", "There is no such screen run.");
      }
      logger.info({ screenRunId: id }, "Screen run closed");
      return { closedScreenRunId: id };
    },
  };
}

/** The error for a refused result, logged with only what the run itself holds: the caller's text stays out. */
function refusedResult(
  { outcome, ...refusal }: Exclude<ResultOutcome, { outcome: "visit_opened" | "screen_run_ended" }>,
  screenRunId: string,
  visit: number,
  logger: Logger,
): ApplicationError {
  const found = outcome !== "screen_run_not_found" && { screenRunId, visit };
  logger.info({ ...found, ...refusal, outcome }, "Screen run result refused");
  switch (outcome) {
    case "screen_run_not_found":
      return new ApplicationError("NOT_FOUND", "There is no such screen run.");
    case "visit_not_open":
      return new ApplicationError("CONFLICT", "This page has already been answered.");
    case "visit_limit_reached":
    case "value_limit_reached":
      return new ApplicationError(
        "CONFLICT",
        "This screen run is too long: open the process again.",
      );
    case "result_not_offered":
      return new ApplicationError("INVALID_INPUT", "The step does not offer this result.", [
        { field: "result", code: "not_offered" },
      ]);
    case "value_refused":
      return new ApplicationError("INVALID_INPUT", "A value is not an id of its record type.", [
        { field: "stateJson", code: "invalid_value" },
      ]);
  }
}

/** Menu entries first, by position, then processes only their links open, each by id. */
function byMenuPosition(a: CheckedManualProcess, b: CheckedManualProcess): number {
  const position = (process: CheckedManualProcess) => process.menu?.position ?? Infinity;
  return position(a) - position(b) || idOf(a).localeCompare(idOf(b));
}

function idOf({ moduleId, key }: CheckedManualProcess): string {
  return `${moduleId}/${key}`;
}

function manualProcessOf(process: CheckedManualProcess): ManualProcess {
  const { moduleId, key, menu, layout } = process;
  return { id: idOf(process), moduleId, key, menu, layout };
}

function signedInUserId(ctx: SecurityContext): string {
  return signedInUser(ctx).userId;
}

function signedInUser(ctx: SecurityContext): SignedInUser {
  if (!ctx.user) throw new ApplicationError("FORBIDDEN", "Only signed-in people open processes.");
  return ctx.user;
}

/**
 * The run's subject: null without a record, the record when the caller can read it, and undefined
 * when they cannot, it is missing or malformed, or the process takes no record.
 */
async function readableSubject(
  ctx: SecurityContext,
  process: CheckedManualProcess,
  recordId: string | null,
  recordTypes: () => RecordTypeRegistry,
): Promise<{ recordType: string; recordId: string } | null | undefined> {
  if (recordId === null) return null;
  const recordType = process.subjectRecordType as RecordType | null;
  if (!recordType) return undefined;
  try {
    const port = createRecordPortService(recordTypes());
    const [record] = await port.readRecordsByIds(ctx, recordType, [recordId], []);
    return record && { recordType, recordId: record.id };
  } catch (error) {
    // Without any read grant on the type, the record is as unknown as a missing one.
    if (error instanceof ApplicationError && error.code === "FORBIDDEN") return undefined;
    throw error;
  }
}
