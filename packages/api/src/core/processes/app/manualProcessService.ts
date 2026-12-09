import { randomUUID } from "node:crypto";
import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext, SignedInUser } from "@getbroccoli/sdk/security";

import { createRecordPortService } from "../../records";
import {
  type CheckedManualProcess,
  type CheckedPageStep,
  type CheckedStep,
  createScreenRuns,
  handOffAtStart,
  ownerOf,
  type ScreenRunStarter,
} from "../domain";
import type {
  ManualProcess,
  ManualProcessRun,
  ManualProcessServiceDependencies,
  ScreenRunMove,
  ScreenRunResult,
  ScreenRunResume,
  ScreenRunStart,
  ScreenRunToResume,
} from "./manualProcessTypes";
import { readOwnTask } from "./pageTasks";
import { readableVisits } from "./readableSelections";
import { createPageTaskService, type PageTaskService } from "./pageTaskService";
import { createScreenRunChanges } from "./screenRunChanges";
import { createScreenRunStore } from "./screenRunStore";
import {
  countedSave,
  createPageViews,
  declaredAsStored,
  idOf,
  manualProcessOf,
  type MoveOutcome,
  moveOf,
  ownTaskId,
  rebuiltRun,
  storedRunOf,
} from "./screenRunViews";

export type {
  ManualProcess,
  ManualProcessRun,
  ManualProcessRunVisit,
  ManualProcessServiceDependencies,
  OpenedScreenRun,
} from "./manualProcessTypes";

/** Opens the manual processes modules declare as screen runs, and gives their pages to people as tasks. */
export interface ManualProcessService extends PageTaskService {
  /** The manual processes a signed-in person may start in the app, by menu position. */
  listManualProcesses: (ctx: SecurityContext) => ManualProcess[];
  /**
   * Opens a screen run of the process for the signed-in person at its first page, about the record
   * when one is named; a first page with an assignee is stored at once as their task instead, and
   * the screen run ends. NOT_FOUND for a process the build does not run or that starts on an event,
   * a record the person cannot read, or a record named for a process whose links name none;
   * CONFLICT when nobody can take the first page.
   */
  startScreenRun: (ctx: SecurityContext, start: ScreenRunStart) => Promise<ScreenRunMove>;
  /**
   * Gives the open visit of the signed-in person's screen run a result, with the values its step
   * reads from the page's state, and returns the run at the next step's page, or the id of the run
   * the result ended. A result leading to action steps stores the run with every visit so far and
   * runs them as Broccoli, with the person as history author, before the next page shows; from then
   * on every result is stored. NOT_FOUND for a run gone or someone else's; CONFLICT for a visit no
   * longer open or a run that would pass its visit or value limit; INVALID_INPUT for a result the
   * step does not offer, a value that is not an id of its record type or that the person cannot
   * read, or params the action refuses; an action's own refusal as it gave it.
   */
  submitScreenRunResult: (ctx: SecurityContext, given: ScreenRunResult) => Promise<ScreenRunMove>;
  /**
   * The signed-in person's run again: their screen run still open, or a stored run they started at
   * its open visit when no task holds it; waiting while a task does, with its id when the task is
   * theirs; the id of a run that ended. UNAVAILABLE while its save is on its way; NOT_FOUND for
   * a run of another process or anything else.
   */
  resumeScreenRun: (ctx: SecurityContext, run: ScreenRunToResume) => Promise<ScreenRunResume>;
  /**
   * Drops the signed-in person's screen run and returns its id, cancelling it if stored;
   * NOT_FOUND when gone or someone else's.
   */
  closeScreenRun: (ctx: SecurityContext, id: string) => Promise<{ closedScreenRunId: string }>;
  /** A stored run with its visits, for whoever started it and those who read every run; null otherwise. */
  readManualProcessRun: (ctx: SecurityContext, id: string) => Promise<ManualProcessRun | null>;
  /** Trusted, for the daily job: cancels stored runs whose latest visit is more than a day old; returns how many. */
  cancelIdleRuns: (ctx: SecurityContext) => Promise<number>;
}

export function createManualProcessService(
  dependencies: ManualProcessServiceDependencies,
): ManualProcessService {
  const { processes, recordTypes, logger, tasks } = dependencies;
  const { now = () => new Date(), newId = randomUUID } = dependencies;
  const byId = new Map(processes.map((process) => [idOf(process), process]));
  const menuOrder = menuOf(processes);
  // Each checked step belongs to one process: a visit's step names the run's process.
  const processOf = new Map<CheckedStep, CheckedManualProcess>(
    processes.flatMap((process) => process.steps.map((step) => [step, process] as const)),
  );
  const store = createScreenRunStore({ ...dependencies, now });
  // A person's 21st run crowds out their least recently used one, which ends if it was stored.
  const evicted: string[] = [];
  const canonicalId = (recordType: string, id: string) =>
    recordTypes()[recordType as RecordType]?.canonicalId(id) ?? null;
  const screenRuns = createScreenRuns({
    now,
    newId,
    canonicalId,
    onEvicted: (id) => evicted.push(id),
  });
  const changes = createScreenRunChanges({ store, screenRuns, logger });
  const { pageOf, opened } = createPageViews(processOf, recordTypes, now);
  const moved = (
    ctx: SecurityContext,
    outcome: MoveOutcome,
    screenRunId: string,
    visit: number,
    result: string,
  ) => moveOf(outcome, { screenRunId, visit, result }, (open) => opened(ctx, open), logger);
  const pageTasks = createPageTaskService({
    ...dependencies,
    store,
    screenRuns,
    byId,
    canonicalId,
    pageOf,
    now,
    newId,
  });
  return {
    ...pageTasks,
    listManualProcesses: (ctx) => {
      signedInUserId(ctx);
      return menuOrder;
    },
    startScreenRun: async (ctx, start) => {
      const starter = starterOf(ctx);
      const found = byId.get(`${start.moduleId}/${start.processKey}`);
      const process = found && opens(starter, found, start) ? found : undefined;
      const subject = process && (await readableSubject(ctx, process, start.recordId, recordTypes));
      if (!process || subject === undefined) {
        // Only ids the build declares: the caller's own text stays out of the logs.
        const declared = process && { moduleId: process.moduleId, processKey: process.key };
        logger.info(
          { ...declared, outcome: process ? "subject_not_found" : "process_not_found" },
          "Screen run refused",
        );
        throw new ApplicationError("NOT_FOUND", "There is no such process.");
      }
      const subjectId = subject?.recordId ?? null;
      const logged = {
        moduleId: process.moduleId,
        processKey: process.key,
        ...("publicVisitor" in starter
          ? { visitorId: starter.publicVisitor.visitorId }
          : { userId: starter.userId }),
        recordType: subject?.recordType,
      };
      if ((process.steps[0] as CheckedPageStep).assignee) {
        // Its first page goes to someone as a task: the run is stored at once, and no screen opens.
        const id = newId();
        const change = handOffAtStart(id, starter, process.steps, subjectId);
        const { nextTask } = await countedSave({ screenRuns, logger }, ownerOf(starter), () =>
          store.storeChange(ctx, process, change),
        ).catch((error: unknown) => {
          const outcome = error instanceof ApplicationError ? error.code : "failed";
          logger.info({ ...logged, outcome }, "Screen run refused");
          throw error;
        });
        logger.info(
          { ...logged, screenRunId: id, nextTaskId: nextTask?.id },
          "Screen run started as a task",
        );
        return { screenRun: null, endedScreenRunId: id, nextTaskId: ownTaskId(ctx, nextTask) };
      }
      const visit = screenRuns.start(starter, process.steps, subject);
      await changes.cancelCrowdedOut(evicted.splice(0));
      logger.info(
        { ...logged, screenRunId: visit.screenRunId, stepKey: visit.step.key },
        "Screen run started",
      );
      return { screenRun: await opened(ctx, visit), endedScreenRunId: null, nextTaskId: null };
    },
    submitScreenRunResult: async (ctx, { screenRunId, visit, result, state }) => {
      const given = screenRuns.giveResult(ownerOf(starterOf(ctx)), screenRunId, {
        visit,
        result,
        state,
      });
      if (given.outcome !== "change_planned") return moved(ctx, given, screenRunId, visit, result);
      const { change } = given;
      const process = processOf.get(change.steps.values().next().value!)!;
      const { committed, nextTask } = await changes.save(ctx, process, change, { visit, result });
      const move = await moved(ctx, committed, screenRunId, visit, result);
      return move.screenRun ? move : { ...move, nextTaskId: ownTaskId(ctx, nextTask) };
    },
    resumeScreenRun: async (ctx, { id, moduleId, processKey }) => {
      const user = signedInUser(ctx);
      const processId = `${moduleId}/${processKey}`;
      const live = screenRuns.currentVisit(user.userId, id);
      if (live && idOf(processOf.get(live.step)!) === processId) {
        return { ...RESUMED, screenRun: await opened(ctx, live) };
      }
      if (screenRuns.saving(user.userId, id, byId.get(processId)?.steps ?? [])) {
        logger.info({ screenRunId: id, outcome: "save_pending" }, "Screen run not resumed");
        throw new ApplicationError(
          "UNAVAILABLE",
          "This page is still being saved: try again shortly.",
        );
      }
      const runId = parseUuid(id);
      const stored = !live && runId && (await store.readStartedRun(user.userId, runId));
      const process = stored && stored.processKey === processId && byId.get(processId);
      if (!stored || !process) {
        logger.info({ outcome: "screen_run_not_found" }, "Screen run not resumed");
        throw new ApplicationError("NOT_FOUND", "There is no such screen run.");
      }
      if (stored.status !== "in_progress") return { ...RESUMED, endedScreenRunId: runId };
      // Its pages, and a task's, no longer fit a process the build declares otherwise.
      if (!declaredAsStored(process, stored)) {
        logger.info({ screenRunId: runId, outcome: "process_changed" }, "Screen run not resumed");
        throw new ApplicationError("NOT_FOUND", "There is no such screen run.");
      }
      const { taskId } = stored.visits.at(-1)!;
      if (taskId) {
        const task = await readOwnTask(tasks, ctx, taskId);
        return {
          ...RESUMED,
          waiting: true,
          nextTaskId: task ? taskId : null,
        };
      }
      const run = rebuiltRun(
        process,
        stored,
        { userId: user.userId, employeeId: user.employeeId },
        now,
      );
      if (!run) throw new ApplicationError("NOT_FOUND", "There is no such screen run.");
      const visit = screenRuns.resume(runId, run);
      await changes.cancelCrowdedOut(evicted.splice(0));
      logger.info(
        { screenRunId: runId, visit: visit.number, stepKey: visit.step.key },
        "Screen run resumed",
      );
      return { ...RESUMED, screenRun: await opened(ctx, visit) };
    },
    closeScreenRun: async (ctx, id) => {
      await changes.close(ownerOf(starterOf(ctx)), id);
      return { closedScreenRunId: id };
    },
    readManualProcessRun: async (ctx, id) => {
      const runId = parseUuid(id);
      const run = runId && (await store.readRun(ctx, runId));
      if (!run) return null;
      // By the bindings it was stored with: the build's pages may read its values otherwise now.
      const visits = await readableVisits(ctx, recordTypes(), run.valueBindings, run.visits);
      return storedRunOf({ ...run, visits });
    },
    cancelIdleRuns: async (ctx) => {
      ctx.requireSystem();
      const cancelled = await store.cancelIdleRuns();
      logger.info({ cancelled }, "Idle stored screen runs cancelled");
      return cancelled;
    },
  };
}

const RESUMED: ScreenRunResume = {
  screenRun: null,
  waiting: false,
  nextTaskId: null,
  endedScreenRunId: null,
};

/** The processes people start in the app, as the menu and links show them; events and public links start the others. */
function menuOf(processes: readonly CheckedManualProcess[]): ManualProcess[] {
  return processes
    .filter(({ visibility }) => visibility.includes("in_app"))
    .sort(byMenuPosition)
    .map(manualProcessOf);
}

/** Menu entries first, by position, then processes only their links open, each by id. */
function byMenuPosition(a: CheckedManualProcess, b: CheckedManualProcess): number {
  const position = (process: CheckedManualProcess) => process.menu?.position ?? Infinity;
  return position(a) - position(b) || idOf(a).localeCompare(idOf(b));
}

function signedInUserId(ctx: SecurityContext): string {
  return signedInUser(ctx).userId;
}

function signedInUser(ctx: SecurityContext): SignedInUser {
  if (!ctx.user) throw new ApplicationError("FORBIDDEN", "Only signed-in people open processes.");
  return ctx.user;
}

/** Who opens or answers a screen run: the signed-in person, or the visitor at a public link. */
function starterOf(ctx: SecurityContext): ScreenRunStarter {
  if (ctx.publicVisitor) return { publicVisitor: ctx.publicVisitor };
  const { userId, employeeId } = signedInUser(ctx);
  return { userId, employeeId };
}

/**
 * Whether the starter may open the process: a signed-in person one visible in the app, a visitor
 * only the public process their link is for, without a record.
 */
function opens(
  starter: ScreenRunStarter,
  process: CheckedManualProcess,
  { recordId }: ScreenRunStart,
): boolean {
  if (!("publicVisitor" in starter)) return process.visibility.includes("in_app");
  return (
    process.visibility.includes("public") &&
    starter.publicVisitor.processId === idOf(process) &&
    recordId === null
  );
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
