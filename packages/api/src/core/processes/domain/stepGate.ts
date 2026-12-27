import type { TriggerEvent } from "./eventTrigger";
import type { ProcessDefinition } from "./processDefinition";
import { closeDecidedApproval, withApprovalStep } from "./processApproval";
import type { RunStep } from "./processRun";
import { reopenRepeatedSteps } from "./repeatedSteps";
import type { StepGate } from "./stepProgress";
import { hasStartDayCome, type StepDayAnchors } from "./stepDay";
import { everyClauseHolds } from "./valueClauses";

/** What holds a run's ready steps back today: their start days, conditions and approval. */
export function stepGateOf(
  { approval }: Pick<ProcessDefinition, "approval">,
  triggerEvent: TriggerEvent | null,
  anchors: StepDayAnchors,
): StepGate {
  return {
    approval,
    hasDayCome: (step) => hasStartDayCome(step, anchors),
    isWanted: ({ onlyWhen = [] }) =>
      everyClauseHolds(onlyWhen, triggerEvent?.payload, anchors.startDay),
  };
}

/** The steps after some completed: those to repeat wait again, those of a decided approval close. */
export function settleSteps(
  { steps, approval }: Pick<ProcessDefinition, "steps" | "approval">,
  progress: readonly RunStep[],
  now: Date,
): RunStep[] {
  const reopened = reopenRepeatedSteps(withApprovalStep(steps, approval), progress);
  return closeDecidedApproval(approval, reopened, now);
}
