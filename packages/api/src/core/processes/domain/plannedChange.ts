import type { CheckedActionStep, CheckedPageStep, CheckedStep } from "./checkManualProcesses";
import { missingFormValue } from "./actionParams";
import { actionVisitBytesOf, bytesOf, type StepValues, valuesOf } from "./pageValues";
import { isActionStep } from "./pageSteps";
import type {
  GivenResult,
  PlannedChange,
  ResultOutcome,
  ScreenRun,
  ScreenRunsDependencies,
  StoredVisit,
  Visit,
} from "./screenRuns";
import type { ScreenRunStarter } from "./screenRunOwners";

/** What a result for a run's open visit does: refused, a move in memory, or a change to store. */
export type PlannedResult =
  | Exclude<
      ResultOutcome,
      {
        outcome:
          | "visit_opened"
          | "screen_run_ended"
          | "screen_run_not_found"
          | "visit_not_open"
          | "visit_saving"
          | "save_limit_reached";
      }
    >
  | { outcome: "ends_unstored" }
  | { outcome: "moves_unstored"; values: StepValues; retainedBytes: number; next: CheckedPageStep };

/** Most visits one screen run keeps, bounding the memory of a run someone keeps going back and forth in. */
const MAX_VISITS_PER_SCREEN_RUN = 1000;

/**
 * Most UTF-8 bytes one screen run's visits keep as JSON: about two named UUIDs for each of its
 * 1,000 visits, as a record type may accept ids of any length.
 */
const MAX_RETAINED_VALUE_BYTES = 128 * 1024;

/** The action steps a result runs, in order, and the page step after them; null when the run ends. */
export function actionsAfter(
  stepsByKey: ReadonlyMap<string, CheckedStep>,
  nextKey: string | null,
): { steps: CheckedActionStep[]; next: CheckedPageStep | null } {
  const steps: CheckedActionStep[] = [];
  let key = nextKey;
  // Startup refuses loops of action steps, so this reaches a page step or the end.
  while (key !== null) {
    const step = stepsByKey.get(key)!;
    if (!isActionStep(step)) return { steps, next: step };
    steps.push(step);
    key = step.next;
  }
  return { steps, next: null };
}

/** The change a result makes through the actions it leads to: the visits to store, its actions, and the page after them. */
export function plannedChange(
  id: string,
  run: ScreenRun,
  {
    result,
    values,
    left,
    actions,
  }: { result: string; values: StepValues; left: number; actions: ReturnType<typeof actionsAfter> },
  visitedAt: Date,
): PlannedChange {
  const open = openVisitOf(run);
  const answered = [...run.visits.slice(0, -1), { ...open, result, values }];
  const actionVisits = actions.steps.map((step, index) => ({
    visit: open.number + 1 + index,
    step,
  }));
  const stored = (run.stored ? answered.slice(-1) : answered).map(toStoredVisit);
  return {
    screenRunId: id,
    starter: run.starter,
    stored: run.stored,
    subjectId: run.subjectId,
    visits: [
      ...stored,
      ...actionVisits.map(({ visit, step }) => ({
        visit,
        stepKey: step.key,
        result: null,
        values: {},
        visitedAt,
      })),
    ],
    actions: actionVisits,
    next: actions.next && {
      visit: open.number + 1 + actions.steps.length,
      step: actions.next,
    },
    latestValues: Object.fromEntries(answered.map(({ step, values }) => [step.key, values])),
    steps: run.steps,
    retainedBytesLeft: left,
    answeredTaskId: null,
  };
}

/** The run's open visit, the last: a page step's, as action steps never stay open. */
export function openVisitOf(run: ScreenRun): Visit & { step: CheckedPageStep } {
  return run.visits.at(-1) as Visit & { step: CheckedPageStep };
}

function toStoredVisit({ number, step, result, values, visitedAt }: Visit): StoredVisit {
  return { visit: number, stepKey: step.key, result, values, visitedAt };
}

/**
 * What a result for the run's open visit does: a refusal; for a run not stored, ending it or
 * moving on in memory; else the change to store, as every result of a stored run is, and one
 * leading through actions or to a page another person sees as a task.
 */
export function planResult(
  id: string,
  run: ScreenRun,
  given: GivenResult,
  canonicalId: ScreenRunsDependencies["canonicalId"],
  at: Date,
): PlannedResult {
  const visit = openVisitOf(run);
  if (!Object.hasOwn(visit.step.next, given.result)) return { outcome: "result_not_offered" };
  const actions = actionsAfter(run.steps, visit.step.next[given.result]!);
  const saving = actions.steps.length > 0 || actions.next?.assignee != null;
  const read = valuesOf(visit.step, given.state, canonicalId, saving);
  if ("refused" in read) return read.refused;
  const { values } = read;
  if (!run.stored && !saving && actions.next === null) return { outcome: "ends_unstored" };
  const added = actions.steps.length + (actions.next ? 1 : 0);
  if (visit.number + added > MAX_VISITS_PER_SCREEN_RUN) return { outcome: "visit_limit_reached" };
  // Counted whether the run goes on or ends: its stored visits keep the values either way.
  const retainedBytes = run.retainedBytes + bytesOf(values);
  if (retainedBytes > MAX_RETAINED_VALUE_BYTES) return { outcome: "value_limit_reached" };
  if (!run.stored && !saving) {
    return { outcome: "moves_unstored", values, retainedBytes, next: actions.next! };
  }
  const left = MAX_RETAINED_VALUE_BYTES - retainedBytes;
  const change = plannedChange(id, run, { result: given.result, values, left, actions }, at);
  const missing = missingFormValue(actions.steps, change.latestValues, run.steps);
  if (missing !== null) return { outcome: "value_missing", value: missing };
  return { outcome: "change_planned", change };
}

/**
 * The change that starts a run on a page another person sees as a task: the run stored with only
 * that page's visit open.
 */
export function handOffAtStart(
  id: string,
  starter: ScreenRunStarter,
  steps: readonly CheckedStep[],
  subjectId: string | null,
): PlannedChange {
  return {
    screenRunId: id,
    starter,
    stored: false,
    subjectId,
    visits: [],
    actions: [],
    next: { visit: 1, step: steps[0] as CheckedPageStep },
    latestValues: {},
    steps: new Map(steps.map((step) => [step.key, step])),
    retainedBytesLeft: MAX_RETAINED_VALUE_BYTES,
    answeredTaskId: null,
  };
}

/** Gives the run the change its store committed: the answered visit, and the action visits after it. */
export function applyCommittedChange(
  run: ScreenRun,
  change: PlannedChange,
  created: ReadonlyMap<number, string>,
  subjectRecordType: string,
  at: Date,
): void {
  run.planned = false;
  run.stored = true;
  const [answered] = change.visits.slice(-1 - change.actions.length);
  Object.assign(run.visits.at(-1)!, { result: answered!.result, values: answered!.values });
  run.retainedBytes += bytesOf(answered!.values) + actionVisitBytesOf(change.actions, created);
  for (const { visit, step } of change.actions) {
    const recordId = created.get(visit);
    if (recordId && run.subjectId === null) {
      Object.assign(run, { subjectId: recordId, subjectRecordType });
    }
    // An action step shows no page; its visit only carries what it created to later steps.
    run.visits.push({
      number: visit,
      step,
      result: null,
      values: recordId ? { recordId } : {},
      visitedAt: at,
    });
  }
}
