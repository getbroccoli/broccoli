import { randomUUID } from "node:crypto";
import { ApplicationError, type Logger } from "@broccoli/sdk";
import { dateInLondon } from "@broccoli/sdk/dates";
import type { RecordType, RecordTypeRegistry } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";
import type { PageSpec } from "@broccoli/web-sdk/pages";

import { createRecordPortService } from "../../records";
import { type CheckedManualProcess, createScreenRuns, type ScreenRun, withToday } from "../domain";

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
}

/** Which process to open, and the record it is about, if any. */
export interface ScreenRunStart {
  moduleId: string;
  processKey: string;
  recordId: string | null;
}

/** An open screen run and the page its current step shows. */
export interface OpenedScreenRun {
  id: string;
  process: ManualProcess;
  page: { stepKey: string; title: string; specJson: PageSpec };
}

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
  const screenRuns = createScreenRuns({ now, newId });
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
      const { firstStep } = process;
      const run = screenRuns.start({
        moduleId: process.moduleId,
        processKey: process.key,
        stepKey: firstStep.key,
        userId,
        subject,
      });
      logger.info(screenRunLog(run), "Screen run started");
      const specJson = withToday(firstStep.page.spec, dateInLondon(now()));
      return {
        id: run.id,
        process: manualProcessOf(process),
        page: { stepKey: firstStep.key, title: firstStep.page.title, specJson },
      };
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

/** Menu entries first, by position, then processes only their links open, each by id. */
function byMenuPosition(a: CheckedManualProcess, b: CheckedManualProcess): number {
  const position = (process: CheckedManualProcess) => process.menu?.position ?? Infinity;
  return position(a) - position(b) || idOf(a).localeCompare(idOf(b));
}

function idOf({ moduleId, key }: CheckedManualProcess): string {
  return `${moduleId}/${key}`;
}

function manualProcessOf(process: CheckedManualProcess): ManualProcess {
  return { id: idOf(process), moduleId: process.moduleId, key: process.key, menu: process.menu };
}

function signedInUserId(ctx: SecurityContext): string {
  if (!ctx.user) throw new ApplicationError("FORBIDDEN", "Only signed-in people open processes.");
  return ctx.user.userId;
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
): Promise<ScreenRun["subject"] | undefined> {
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

function screenRunLog({ id, moduleId, processKey, stepKey, userId, subject }: ScreenRun) {
  return {
    screenRunId: id,
    moduleId,
    processKey,
    stepKey,
    userId,
    recordType: subject?.recordType,
  };
}
