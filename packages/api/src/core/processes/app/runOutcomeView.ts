import type { TaskResult } from "@getbroccoli/sdk/tasks";

import { resultLabel, type Task } from "../../tasks";
import type { OutcomeRule, RunStep } from "../domain";
import type { RunOutcome } from "./processViews";

/**
 * An outcome step's result as readers see it: labelled by its run's choices, with who gave it and
 * when. `at` is when the outcome was given: the moment of the change it caused when its reader
 * knows it, else when its step finished.
 */
export function runOutcomeView(
  given: RunStep & { result: TaskResult },
  rule: OutcomeRule,
  task: Task | undefined,
  at: Date,
): RunOutcome {
  return {
    ...given.result,
    label: Object.hasOwn(rule.labels, given.result.code)
      ? rule.labels[given.result.code]!
      : task
        ? resultLabel(task.resultForm!, given.result.code)
        : given.result.code,
    byEmployeeId: task?.doneByEmployeeId ?? null,
    at,
  };
}
