import { randomUUID } from "node:crypto";
import { ApplicationError, type Logger, parseUuid } from "@broccoli/sdk";
import { dateInLondon } from "@broccoli/sdk/dates";
import type { ManualLayout } from "@broccoli/sdk/processes";
import type { RecordType, RecordTypeRegistry } from "@broccoli/sdk/records";
import type { SecurityContext, SignedInUser } from "@broccoli/sdk/security";
import type { Orm, Transact } from "@broccoli/sdk/db";
import type { PageSpec } from "@broccoli/web-sdk/pages";

import { createRecordPortService } from "../../records";
import {
  type CheckedManualProcess,
  type CheckedStep,
  type CommittedOutcome,
  createScreenRuns,
  type ManualProcessActions,
  type OpenVisit,
  type PlannedChange,
  type ResultOutcome,
  withToday,
} from "../domain";
import { createScreenRunStore } from "./screenRunStore";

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
   * the result ended. A result leading to action steps stores the run with every visit so far and
   * runs them as Broccoli, with the person as history author, before the next page shows; from then
   * on every result is stored. NOT_FOUND for a run gone or someone else's; CONFLICT for a visit no
   * longer open or a run that would pass its visit or value limit; INVALID_INPUT for a result the
   * step does not offer, a value that is not an id of its record type or that the person cannot
   * read, or params the action refuses; an action's own refusal as it gave it.
   */
  submitScreenRunResult: (ctx: SecurityContext, given: ScreenRunResult) => Promise<ScreenRunMove>;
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

/** A stored run of a manual process with its visits in order. */
export interface ManualProcessRun {
  id: string;
  process: ManualProcess;
  status: "in_progress" | "finished" | "cancelled";
  visits: ManualProcessRunVisit[];
}

/** A visit of a stored run: a page's with its result and values, or an action step's. */
export interface ManualProcessRunVisit {
  visit: number;
  stepKey: string;
  result: string | null;
  values: Record<string, string | null>;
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
  orm: Orm;
  transact: Transact;
  /** The manual processes of the build's modules, as startup checked them. */
  processes: readonly CheckedManualProcess[];
  /** The actions modules registered, which action steps run. */
  actions: ManualProcessActions;
  /** Every registered record type, read on each start: a subject is read through its record port. */
  recordTypes: () => RecordTypeRegistry;
  logger: Logger;
  /** The clock: when a screen run goes idle, and today in London for its pages. */
  now?: () => Date;
  newId?: () => string;
}

export function createManualProcessService({
  orm,
  transact,
  processes,
  actions,
  recordTypes,
  logger,
  now = () => new Date(),
  newId = randomUUID,
}: ManualProcessServiceDependencies): ManualProcessService {
  const byId = new Map(processes.map((process) => [idOf(process), process]));
  const menuOrder = [...processes].sort(byMenuPosition).map(manualProcessOf);
  // Each checked step belongs to one process: a visit's step names the run's process.
  const processOf = new Map<CheckedStep, CheckedManualProcess>(
    processes.flatMap((process) => process.steps.map((step) => [step, process] as const)),
  );
  const store = createScreenRunStore({ orm, transact, actions, recordTypes, logger, now });
  // A person's 21st run crowds out their least recently used one, which ends if it was stored.
  const evicted: string[] = [];
  const screenRuns = createScreenRuns({
    now,
    newId,
    canonicalId: (recordType, id) =>
      recordTypes()[recordType as RecordType]?.canonicalId(id) ?? null,
    onEvicted: (id) => evicted.push(id),
  });
  const cancelLeft = async (ids: readonly string[]) => {
    for (const id of await store.cancelLeftRuns(ids)) {
      logger.info(
        { screenRunId: id, outcome: "cancelled_because_person_left" },
        "Stored screen run ended",
      );
    }
  };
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
  const processOfChange = (change: PlannedChange) =>
    processOf.get(change.steps.values().next().value!)!;
  const moved = (
    outcome: Exclude<ResultOutcome, { outcome: "change_planned" }> | CommittedOutcome,
    screenRunId: string,
    visit: number,
    result: string,
  ): ScreenRunMove => {
    switch (outcome.outcome) {
      case "visit_opened":
        logger.info(
          { screenRunId, visit, result, nextStepKey: outcome.visit.step.key },
          "Screen run result given",
        );
        return { screenRun: opened(outcome.visit), endedScreenRunId: null };
      case "screen_run_ended":
        logger.info(
          { screenRunId, visit, result, outcome: outcome.outcome },
          "Screen run result given",
        );
        return { screenRun: null, endedScreenRunId: screenRunId };
      default:
        throw refusedResult(outcome, screenRunId, visit, logger);
    }
  };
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
      await cancelLeft(evicted.splice(0));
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
    submitScreenRunResult: async (ctx, { screenRunId, visit, result, state }) => {
      const given = screenRuns.giveResult(signedInUserId(ctx), screenRunId, {
        visit,
        result,
        state,
      });
      if (given.outcome !== "change_planned") return moved(given, screenRunId, visit, result);
      const { change } = given;
      let created: Map<number, string>;
      try {
        created = await store.storeChange(ctx, processOfChange(change), change);
      } catch (error) {
        screenRuns.release(change);
        const outcome = error instanceof ApplicationError ? error.code : "failed";
        logger.info({ screenRunId, visit, result, outcome }, "Screen run change not stored");
        throw error;
      }
      logger.info(
        {
          screenRunId,
          visit,
          result,
          firstChange: !change.stored,
          actionSteps: change.actions.map(({ step }) => step.key),
        },
        "Screen run change stored",
      );
      const committed = screenRuns.commit(change, created);
      // Closed or dropped while saving: its cancel ran before the stored run was visible.
      if (committed.outcome === "screen_run_ended" && change.next) {
        // The change is stored; a failed cancel leaves the run to the daily idle check.
        await cancelLeft([screenRunId]).catch((error: unknown) =>
          logger.error(
            { screenRunId, kind: error instanceof Error ? error.name : "unknown" },
            "Stored screen run not ended",
          ),
        );
      }
      return moved(committed, screenRunId, visit, result);
    },
    closeScreenRun: async (ctx, id) => {
      if (!screenRuns.close(signedInUserId(ctx), id)) {
        logger.info({ outcome: "screen_run_not_found" }, "Screen run not closed");
        throw new ApplicationError("NOT_FOUND", "There is no such screen run.");
      }
      logger.info({ screenRunId: id }, "Screen run closed");
      await cancelLeft([id]);
      return { closedScreenRunId: id };
    },
    readManualProcessRun: async (ctx, id) => {
      const runId = parseUuid(id);
      const run = runId && (await store.readRun(ctx, runId));
      if (!run) return null;
      // From the stored definition, so a run stays readable after its module is turned off.
      const { menu, layout } = run.definition.trigger;
      const [moduleId, key] = splitProcessKey(run.processKey);
      return {
        id: run.id,
        process: manualProcessOf({
          moduleId,
          key,
          menu: menu ?? null,
          layout: layout ?? "with_navigation",
        }),
        status: run.status,
        visits: run.visits,
      };
    },
    cancelIdleRuns: async (ctx) => {
      ctx.requireSystem();
      const cancelled = await store.cancelIdleRuns();
      logger.info({ cancelled }, "Idle stored screen runs cancelled");
      return cancelled;
    },
  };
}

/** The error for a refused result, logged with only what the run itself holds: the caller's text stays out. */
function refusedResult(
  {
    outcome,
    ...refusal
  }: Exclude<ResultOutcome, { outcome: "visit_opened" | "screen_run_ended" | "change_planned" }>,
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

type ProcessShown = Pick<CheckedManualProcess, "moduleId" | "key" | "menu" | "layout">;

function idOf({ moduleId, key }: ProcessShown): string {
  return `${moduleId}/${key}`;
}

/** `<moduleId>/<key>` split at its last slash, as a module id may hold dots but a key no slash. */
function splitProcessKey(processKey: string): [string, string] {
  const slash = processKey.lastIndexOf("/");
  return [processKey.slice(0, slash), processKey.slice(slash + 1)];
}

function manualProcessOf(process: ProcessShown): ManualProcess {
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
