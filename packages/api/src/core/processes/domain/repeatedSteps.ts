import {
  type ApprovalRule,
  approvalStateOf,
  decidersWithoutYes,
  withApprovalStep,
} from "./processApproval";
import type { AfterEntry, StepBase } from "./processDefinition";
import type { RunStep } from "./processRun";
import { isEntryMet } from "./stepProgress";

/**
 * The progress with each step whose `again` entry is now met waiting once more, with every step
 * after it: a repair done sends its check back to be done again. The entry's own step comes after
 * the one it repeats, so it waits again too and repeats it once per completion. Repeating one
 * decision of a decided approval repeats the others that are not a yes, so old ones settle nothing.
 */
export function reopenRepeatedSteps(
  givenSteps: readonly StepBase[],
  approval: ApprovalRule | null | undefined,
  progress: readonly RunStep[],
): RunStep[] {
  const steps = withApprovalStep(givenSteps, approval);
  const rowOf = new Map(progress.map((row) => [row.stepKey, row]));
  const repeated = steps.filter(({ after }) =>
    after.some((entry) => entry.again && isAnswered(entry, rowOf.get(entry.step))),
  );
  const withStepsAfter = (keys: string[]) =>
    keys.flatMap((key) => [key, ...stepsAfter(steps, key)]);
  const reopened = new Set(withStepsAfter(repeated.map(({ key }) => key)));
  const isDecidedAgain =
    approval &&
    approval.steps.some((key) => reopened.has(key)) &&
    approvalStateOf(approval, progress).status !== "pending";
  if (isDecidedAgain) {
    withStepsAfter(decidersWithoutYes(approval, progress)).forEach((key) => reopened.add(key));
  }
  return progress.map((row) =>
    reopened.has(row.stepKey)
      ? {
          ...row,
          status: "step_waiting_to_start",
          taskId: null,
          assigneeNote: null,
          skipReason: null,
          finishedAt: null,
          result: null,
        }
      : row,
  );
}

/** Met by the step being done; one skipped changed nothing, so it repeats nothing. */
function isAnswered(entry: AfterEntry, row: RunStep | undefined): boolean {
  return row?.status === "step_completed" && isEntryMet(entry, row);
}

/** Every step that waits for `key`, directly or through others, `again` entries aside. */
export function stepsAfter(steps: readonly StepBase[], key: string): Set<string> {
  const found = new Set<string>();
  const toVisit = [key];
  while (toVisit.length > 0) {
    const from = toVisit.pop()!;
    for (const step of steps) {
      const waits = step.after.some((entry) => !entry.again && entry.step === from);
      if (!waits || found.has(step.key)) continue;
      found.add(step.key);
      toVisit.push(step.key);
    }
  }
  return found;
}
