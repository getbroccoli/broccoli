import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type {
  ProcessActionRegistration,
  ProcessActionResult,
  ProcessActionRun,
} from "@getbroccoli/sdk/processes";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";

import { manualRunRepository } from "../db";
import {
  type CheckedActionStep,
  type PlannedChange,
  type RegisteredActions,
  referencesIn,
  resolvedParam,
  selectedRecordTypeOf,
  type StepValues,
} from "../domain";
import { readableIds } from "./readableSelections";
import { subjectOf } from "./storedRuns";

/** Runs the actions a screen run's change gives, after checking the records it selects. */
export interface ScreenRunActions {
  /**
   * Before the transaction: refuses a list selection the person cannot read, as the record port
   * reads on its own connection, which a held lock must not wait on.
   */
  checkSelections(ctx: SecurityContext, change: PlannedChange): Promise<void>;
  /**
   * Runs the change's actions in order as Broccoli, with the person as history author, each visit
   * stored with the record it created; returns those ids by visit.
   */
  runActions(
    tx: Tx,
    ctx: SecurityContext,
    change: ActionsToRun,
    run: ProcessActionRun,
  ): Promise<Map<number, string>>;
}

/** The part of a change its actions read: the run, its subject, its values and the actions by visit. */
export type ActionsToRun = Pick<
  PlannedChange,
  "screenRunId" | "subjectId" | "actions" | "latestValues"
>;

export interface ScreenRunActionsDependencies {
  actions: RegisteredActions;
  recordTypes: () => RecordTypeRegistry;
  now: () => Date;
}

export function createScreenRunActions(
  dependencies: ScreenRunActionsDependencies,
): ScreenRunActions {
  return {
    checkSelections: (ctx, change) => checkSelections(dependencies, ctx, change),
    runActions: (tx, ctx, change, run) => runActions(dependencies, tx, ctx, change, run),
  };
}

/**
 * Runs the change's actions in order as Broccoli, with the person as history author, each visit
 * stored with the record it created, which later steps and the run's subject read; returns those
 * ids by visit.
 */
async function runActions(
  dependencies: ScreenRunActionsDependencies,
  tx: Tx,
  ctx: SecurityContext,
  change: ActionsToRun,
  run: ProcessActionRun,
): Promise<Map<number, string>> {
  const { now } = dependencies;
  const runs = manualRunRepository(tx);
  let latestValues: Record<string, StepValues> = { ...change.latestValues };
  let subjectId = change.subjectId;
  const created = new Map<number, string>();
  for (const { visit, step } of change.actions) {
    const registration = dependencies.actions[step.action.name]!;
    const system = PrincipalSecurityContext.system();
    const outcome = await registration.run(system, tx, {
      run,
      step: { key: step.key },
      params: parsedParams(registration, step, latestValues, run.recordId),
      author: ctx,
      cause: { kind: "PROCESS_RUN_STEP", ref: `${change.screenRunId}/${visit}` },
    });
    requireDeclaredType(step.action.name, registration.creates, outcome);
    const recordId = outcome?.createdRecord.recordId ?? null;
    // A computed key, not an assignment, so a step keyed `__proto__` stays an own entry.
    latestValues = { ...latestValues, [step.key]: recordId ? { recordId } : {} };
    if (recordId) created.set(visit, recordId);
    if (outcome && subjectId === null) {
      subjectId = recordId;
      Object.assign(run, await subjectOf(dependencies, tx, outcome.createdRecord));
      await runs.setSubject(change.screenRunId, run);
    }
    await runs.insertVisits(change.screenRunId, [
      { visit, stepKey: step.key, result: null, values: latestValues[step.key]!, visitedAt: now() },
    ]);
  }
  return created;
}

/** The step's params with their references resolved, as its action's schema parses them. */
function parsedParams(
  registration: ProcessActionRegistration<unknown>,
  step: CheckedActionStep,
  latestValues: Readonly<Record<string, StepValues>>,
  subjectId: string,
): unknown {
  // Entries, not assignments, so a param named `__proto__` stays an own property.
  const params = Object.fromEntries(
    Object.entries(step.action.params).map(([name, param]) => [
      name,
      resolvedParam(param, latestValues, subjectId),
    ]),
  );
  const parsed = registration.params.safeParse(params);
  if (!parsed.success) {
    throw new ApplicationError("INVALID_INPUT", "The page's values do not fit the step's action.", [
      { field: "stateJson", code: "invalid_value" },
    ]);
  }
  return parsed.data;
}

/** Refuses a created record of another type than the action declares, which later steps would misread. */
function requireDeclaredType(
  action: string,
  creates: string | undefined,
  outcome: void | ProcessActionResult,
): void {
  const createdType = outcome?.createdRecord.recordType;
  if (createdType !== undefined && createdType !== creates) {
    throw new Error(
      `Action ${action} returned a ${createdType} record, but declares that it creates ${creates ?? "none"}.`,
    );
  }
}

/**
 * Re-reads as the person each record a list selection gives an action, and each one the visits
 * they store select, so a forged id they cannot read changes nothing, nor reaches whoever answers
 * a later page. A selection is a page step's value, which no action changes.
 */
async function checkSelections(
  { recordTypes }: ScreenRunActionsDependencies,
  ctx: SecurityContext,
  change: PlannedChange,
): Promise<void> {
  const selected = new Map<string, Set<string>>();
  const select = (recordType: string, id: unknown) => {
    if (typeof id === "string")
      selected.set(recordType, (selected.get(recordType) ?? new Set()).add(id));
  };
  for (const param of change.actions.flatMap(({ step }) => Object.values(step.action.params))) {
    for (const reference of referencesIn(param)) {
      const recordType = selectedRecordTypeOf(reference, change.steps);
      // A selection is a `$step` reference, which never reads the subject.
      if (recordType) select(recordType, resolvedParam(reference, change.latestValues, ""));
    }
  }
  for (const { stepKey, values } of change.visits) {
    const step = change.steps.get(stepKey);
    if (!step || "action" in step) continue;
    for (const [name, value] of Object.entries(step.values)) {
      if (value.selected && value.recordType) select(value.recordType, values[name]);
    }
  }
  for (const [recordType, ids] of selected) {
    if ((await readableIds(ctx, recordTypes(), recordType, [...ids])).size !== ids.size) {
      throw new ApplicationError("INVALID_INPUT", "A value is not an id of its record type.", [
        { field: "stateJson", code: "invalid_value" },
      ]);
    }
  }
}
