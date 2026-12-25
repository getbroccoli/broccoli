import type { RecordType } from "@getbroccoli/sdk/records";

import type { Task } from "../../tasks";
import type { StoredProcess } from "../db";
import {
  APPROVAL_DECIDE_STEP,
  isBuiltInApprovalProcess,
  type OutcomeRule,
  outcomeOf,
  type ProcessRun,
} from "../domain";
import type { TaskApprovalSubjectKey } from "../ports";
import type { StepProgress } from "./processViews";
import { runOutcomeView } from "./runOutcomeView";

/** How far the run is, and its outcome when the task is its outcome step's. */
export function progressOf(
  run: ProcessRun,
  { key, builtIn, name }: StoredProcess,
  rule: OutcomeRule | null,
  { task, stepKey }: { task: Task; stepKey: string },
): StepProgress {
  const counted = run.steps.filter(
    ({ status }) => status !== "step_skipped" && status !== "step_not_reached",
  );
  const decides = stepKey === rule?.step;
  const given = decides ? outcomeOf(rule, run) : null;
  return {
    processName: name,
    subjectEmployeeId: run.subjectEmployeeId,
    status: run.status,
    endedAt: run.finishedAt ?? run.cancelledAt,
    doneSteps: counted.filter(({ status }) => status === "step_completed").length,
    totalSteps: counted.length,
    decidesOutcome: decides,
    outcome: given && runOutcomeView(given, rule!, task, given.finishedAt!),
    approval: approvalSubjectOf(run, { key, builtIn }, stepKey),
  };
}

/**
 * The record the task's step decides, for the decide step of a built-in manager or owner approval
 * only: a module's own process with a similar result form is no approval.
 */
function approvalSubjectOf(
  run: ProcessRun,
  { key, builtIn }: Pick<StoredProcess, "key" | "builtIn">,
  stepKey: string,
): TaskApprovalSubjectKey | undefined {
  const isApproval = isBuiltInApprovalProcess(key, builtIn);
  if (!isApproval || stepKey !== APPROVAL_DECIDE_STEP) return undefined;
  return { recordType: run.recordType as RecordType, recordId: run.recordId };
}
