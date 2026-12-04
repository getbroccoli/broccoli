import type { CheckedActionStep, CheckedPageStep } from "./checkManualProcesses";
import { isActionStep } from "./pageSteps";
import type { PlannedChange, ScreenRun, StepValues, StoredVisit, Visit } from "./screenRuns";

/** The action steps a result runs, in order, and the page step after them; null when the run ends. */
export function actionsAfter(
  run: ScreenRun,
  nextKey: string | null,
): { steps: CheckedActionStep[]; next: CheckedPageStep | null } {
  const steps: CheckedActionStep[] = [];
  let key = nextKey;
  // Startup refuses loops of action steps, so this reaches a page step or the end.
  while (key !== null) {
    const step = run.steps.get(key)!;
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
