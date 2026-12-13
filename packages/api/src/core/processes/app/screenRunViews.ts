import { isDeepStrictEqual } from "node:util";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { dateInLondon } from "@getbroccoli/sdk/dates";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import {
  bindingsOf,
  type CheckedManualProcess,
  type CheckedPageStep,
  type CheckedStep,
  type PageState,
  withToday,
  type CommittedOutcome,
  newScreenRun,
  type OpenVisit,
  type PlannedChange,
  type ResultOutcome,
  type ScreenRun,
  type ScreenRuns,
  type ScreenRunStarter,
  type Visit,
} from "../domain";
import type { StoredManualRun } from "../db";
import type {
  ManualProcess,
  ManualProcessRun,
  OpenedScreenRun,
  ScreenRunMove,
} from "./manualProcessTypes";
import { readableState } from "./readableSelections";
import type { StoredChange } from "./screenRunStore";

// How screen runs, stored runs and their results look to the manual process service's callers.

/** Every page the service returns, as its viewer may see it, while the run keeps every value. */
export function createPageViews(
  processOf: ReadonlyMap<CheckedStep, CheckedManualProcess>,
  recordTypes: () => RecordTypeRegistry,
  now: () => Date,
) {
  const pageOf = async (
    ctx: SecurityContext,
    step: CheckedPageStep,
    visit: number,
    state: PageState,
    subjectRecordType: string | null,
  ): Promise<OpenedScreenRun["page"]> => ({
    visit,
    stepKey: step.key,
    title: step.page.title,
    specJson: withToday(step.page.spec, dateInLondon(now())),
    stateJson: await readableState(
      ctx,
      recordTypes(),
      bindingsOf(processOf.get(step)!.steps),
      state,
      subjectRecordType,
    ),
  });
  const opened = async (ctx: SecurityContext, visit: OpenVisit): Promise<OpenedScreenRun> => ({
    id: visit.screenRunId,
    process: manualProcessOf(processOf.get(visit.step)!),
    page: await pageOf(ctx, visit.step, visit.number, visit.state, visit.subjectRecordType),
  });
  return { pageOf, opened };
}

/** The new task's id when it is the caller's own, as the caller's page goes on there. */
export function ownTaskId(ctx: SecurityContext, task: StoredChange["nextTask"]): string | null {
  return task && task.assigneeEmployeeId === ctx.user?.employeeId ? task.id : null;
}

/** Stores a change no screen run plans among the person's saves; UNAVAILABLE when too many are on their way. */
export async function countedSave<T>(
  { screenRuns, logger }: { screenRuns: ScreenRuns; logger: Logger },
  userId: string,
  save: () => Promise<T>,
): Promise<T> {
  if (!screenRuns.holdSave(userId)) {
    logger.info({ userId, outcome: "save_limit_reached" }, "Save refused");
    throw new ApplicationError("UNAVAILABLE", "Too many saves are still going: try again shortly.");
  }
  try {
    return await save();
  } finally {
    screenRuns.releaseSave(userId);
  }
}

/**
 * Whether the build declares the process and binds its page values as the run stored them, so its
 * pages and answers still fit; never for a run stored without its values' bindings.
 */
export function declaredAsStored(process: CheckedManualProcess, stored: StoredManualRun): boolean {
  // As stored: JSON, which drops what the build leaves undefined.
  const asStored = (value: unknown): unknown => JSON.parse(JSON.stringify(value));
  return (
    isDeepStrictEqual(
      asStored(withoutMenuIcon(process.declaration)),
      withoutMenuIcon(stored.definition),
    ) && isDeepStrictEqual(asStored(bindingsOf(process.steps)), stored.valueBindings)
  );
}

/** A sidebar icon can change without altering a run's pages or answers. */
function withoutMenuIcon(definition: StoredManualRun["definition"]): StoredManualRun["definition"] {
  const { trigger } = definition;
  if (trigger.kind !== "manual" || !trigger.menu) return definition;
  const menu = { ...trigger.menu };
  delete menu.icon;
  return { ...definition, trigger: { ...trigger, menu } };
}

/**
 * The stored run as a screen run of the build's process, for `starter`, at its open visit; null
 * when the build declares the process otherwise than the run stored it, or its open visit is no page.
 */
export function rebuiltRun(
  process: CheckedManualProcess,
  stored: StoredManualRun,
  starter: ScreenRunStarter,
  now: () => Date,
): ScreenRun | null {
  if (!declaredAsStored(process, stored)) return null;
  const steps = new Map(process.steps.map((step) => [step.key, step]));
  const visits: Visit[] = [];
  for (const { visit, stepKey, result, values } of stored.visits) {
    const step = steps.get(stepKey);
    if (!step) return null;
    visits.push({ number: visit, step, result, values, visitedAt: now() });
  }
  const open = visits.at(-1);
  if (!open || open.result !== null || !("page" in open.step)) return null;
  // A run about no record is about its starter, which its pages do not show as the subject.
  const subject = stored.subjectIsStarter ? null : stored;
  return newScreenRun(starter, steps, subject, visits, true);
}

export type MoveOutcome = Exclude<ResultOutcome, { outcome: "change_planned" }> | CommittedOutcome;

/** Where a result took the run, logged with only what the run holds; the error for a refusal. */
export async function moveOf(
  outcome: MoveOutcome,
  { screenRunId, visit, result }: { screenRunId: string; visit: number; result: string },
  opened: (visit: OpenVisit) => Promise<OpenedScreenRun>,
  logger: Logger,
): Promise<ScreenRunMove> {
  switch (outcome.outcome) {
    case "visit_opened":
      logger.info(
        { screenRunId, visit, result, nextStepKey: outcome.visit.step.key },
        "Screen run result given",
      );
      return { screenRun: await opened(outcome.visit), endedScreenRunId: null, nextTaskId: null };
    case "screen_run_ended":
      logger.info(
        { screenRunId, visit, result, outcome: outcome.outcome },
        "Screen run result given",
      );
      return { screenRun: null, endedScreenRunId: screenRunId, nextTaskId: null };
    default:
      throw refusedResult(outcome, screenRunId, visit, logger);
  }
}

/**
 * What a refused save's log carries beside its outcome: its action steps, and an `ApplicationError`'s
 * field ids and codes, never values.
 */
export function refusedSaveDetail(
  error: unknown,
  actions: PlannedChange["actions"],
): { actionSteps: string[]; fields?: { field: string; code: string }[] } {
  return {
    actionSteps: actions.map(({ step }) => step.key),
    ...(error instanceof ApplicationError
      ? { fields: error.fieldErrors.map(({ field, code }) => ({ field, code })) }
      : {}),
  };
}

/** The error for a refused result, logged with only what the run itself holds: the caller's text stays out. */
export function refusedResult(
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
    case "save_limit_reached":
    case "visit_saving":
      return new ApplicationError("UNAVAILABLE", TRY_SHORTLY[outcome]);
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
    case "value_missing":
      return new ApplicationError(
        "INVALID_INPUT",
        "The form has not loaded: try again once it shows.",
        [{ field: "stateJson", code: "missing_value" }],
      );
    case "value_refused":
      return new ApplicationError("INVALID_INPUT", "A value is not an id of its record type.", [
        { field: "stateJson", code: "invalid_value" },
      ]);
    case "value_unfit":
      return new ApplicationError("INVALID_INPUT", "A value does not fit its input.", [
        { field: "stateJson", code: "invalid_value" },
      ]);
  }
}

/** Why a result may go through if given again shortly. */
const TRY_SHORTLY = {
  save_limit_reached: "Too many saves are still going: try again shortly.",
  visit_saving: "Your last answer is still being saved: try again shortly.",
};

export type RefusedOutcome = Parameters<typeof refusedResult>[0];

type ProcessShown = Pick<CheckedManualProcess, "moduleId" | "key" | "menu" | "layout">;

export function idOf({ moduleId, key }: ProcessShown): string {
  return `${moduleId}/${key}`;
}

/** A stored run as people read it, from its stored definition, so it outlives its module. */
export function storedRunOf(run: StoredManualRun): ManualProcessRun {
  const { trigger } = run.definition;
  const menu = trigger.kind === "manual" ? (trigger.menu ?? null) : null;
  const [moduleId, key] = splitProcessKey(run.processKey);
  const process = { moduleId, key, menu, layout: trigger.layout ?? "with_navigation" };
  const visits = run.visits.map(({ visit, stepKey, result, values }) => ({
    visit,
    stepKey,
    result,
    values,
  }));
  return { id: run.id, process: manualProcessOf(process), status: run.status, visits };
}

/** `<moduleId>/<key>` split at its last slash, as a module id may hold dots but a key no slash. */
function splitProcessKey(processKey: string): [string, string] {
  const slash = processKey.lastIndexOf("/");
  return [processKey.slice(0, slash), processKey.slice(slash + 1)];
}

export function manualProcessOf(process: ProcessShown): ManualProcess {
  const { moduleId, key, menu, layout } = process;
  return { id: idOf(process), moduleId, key, menu, layout };
}
