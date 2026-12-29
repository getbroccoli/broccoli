import type { Logger } from "@getbroccoli/sdk";
import type { TaskResultForm } from "@getbroccoli/sdk/tasks";

import {
  type AssigneeCandidates,
  approvalRequesterId,
  approvalTriggerItems,
  isApprovalDecideStep,
  isBuiltInApprovalProcess,
  type ProcessRunFields,
  type ResolvedAssignee,
  resolveApprovalAssignee,
  resolveAssignee,
  type RunStep,
  type TaskStep,
  type TriggerEvent,
} from "../domain";

/** The requester a built-in approval run belongs to; null for every other run. */
export function approvalRequesterOf(
  processKey: string,
  builtIn: boolean,
  triggerEvent: TriggerEvent | null,
): string | null {
  return isBuiltInApprovalProcess(processKey, builtIn) ? approvalRequesterId(triggerEvent) : null;
}

/** Picks each step's assignee, walking a built-in approval's self-approval chain. */
export function assigneeFrom(
  candidates: AssigneeCandidates,
  {
    processKey,
    builtIn,
    triggerEvent,
  }: { processKey: string; builtIn: boolean; triggerEvent: TriggerEvent | null },
): (step: TaskStep) => ResolvedAssignee | null {
  const requesterEmployeeId = approvalRequesterOf(processKey, builtIn, triggerEvent);
  return (step: TaskStep) => {
    if (isApprovalDecideStep(processKey, builtIn, step.key)) {
      return resolveApprovalAssignee({ processKey, candidates, requesterEmployeeId });
    }
    return resolveAssignee(step.task.assignee, candidates);
  };
}

/** Logs when a built-in approval's chain chose someone other than its first candidate. */
export function logApprovalFallbacks(
  logger: Logger,
  runId: string,
  processKey: string,
  builtIn: boolean,
  progress: readonly RunStep[],
): void {
  if (!isBuiltInApprovalProcess(processKey, builtIn)) return;
  for (const { stepKey, status, assigneeNote } of progress) {
    if (status !== "step_awaiting_task_completion" || !assigneeNote) continue;
    logger.info(
      { runId, stepKey, assigneeNote },
      "Approval assignee fell past the first candidate",
    );
  }
}

/** The form an approval's decide task gets: one answer per item when the request listed items. */
export function resultFormOf({
  run,
  processKey,
  builtIn,
  step,
}: {
  run: Pick<ProcessRunFields, "triggerEvent">;
  processKey: string;
  builtIn: boolean;
  step: TaskStep;
}): TaskResultForm | null {
  return isApprovalDecideStep(processKey, builtIn, step.key) &&
    approvalTriggerItems(run.triggerEvent).length > 0
    ? { kind: "items" }
    : step.task.resultForm;
}
