import type { StepBase } from "./processDefinition";
import type { RunStep } from "./processRun";

/** How several people's decisions approve a run together. */
export interface ApprovalRule {
  /** The steps that decide; one the process did not need has no say. */
  steps: string[];
  /** How many must approve: every one that has a say, or this many. */
  needed: "all" | number;
  /** The result code that approves; any other rejects. */
  approvedBy: string;
}

/**
 * How a step's `after` names the approval as a whole: decided, or decided with the result
 * `approved` or `rejected`.
 */
export const APPROVAL_STEP = "$approval";
export const APPROVAL_RESULTS = ["approved", "rejected"] as const;

/** The steps with the approval as one more, which comes after every step that decides it. */
export function withApprovalStep(
  steps: readonly StepBase[],
  approval: ApprovalRule | null | undefined,
): StepBase[] {
  if (!approval) return [...steps];
  const after = approval.steps.map((step) => ({ step, when: null }));
  return [...steps, { key: APPROVAL_STEP, after, join: "all" }];
}

type StepStanding = Pick<RunStep, "stepKey" | "status" | "result" | "skipReason">;

/** The progress with the approval as one more step: completed with its outcome once decided. */
export function withApprovalProgress(
  progress: readonly StepStanding[],
  approval: ApprovalRule | null | undefined,
): StepStanding[] {
  if (!approval) return [...progress];
  const row = { stepKey: APPROVAL_STEP, result: null, skipReason: null };
  const deciders = progress.filter(({ stepKey }) => approval.steps.includes(stepKey));
  // The process went another way before anyone was asked, so nothing was approved or rejected.
  if (deciders.every(({ status }) => status === "step_not_reached")) {
    return [...progress, { ...row, status: "step_not_reached" }];
  }
  const { status } = approvalStateOf(approval, progress);
  if (status === "pending") {
    return [...progress, { ...row, status: "step_waiting_to_start" }];
  }
  return [
    ...progress,
    { ...row, status: "step_completed", result: { code: status, comment: null } },
  ];
}

export type ApprovalStatus = "pending" | "approved" | "rejected";

/** Where an approval stands, and the numbers that say why. */
export interface ApprovalState {
  status: ApprovalStatus;
  approved: number;
  rejected: number;
  /** Deciding steps not decided yet. */
  open: number;
  needed: number;
}

/** Approved once enough approve; rejected once too few are left to reach that; pending between. */
export function approvalStateOf(
  rule: ApprovalRule,
  progress: readonly StepStanding[],
): ApprovalState {
  const rows = progress.filter(({ stepKey }) => rule.steps.includes(stepKey));
  const decided = rows.filter(({ status }) => status === "step_completed");
  const approved = decided.filter(({ result }) => result?.code === rule.approvedBy).length;
  const rejected = decided.length - approved;
  const open = rows.filter(({ status }) => OPEN_STATUSES.has(status)).length;
  // Nobody could be asked, so what they had to say stays missing rather than counting as a yes.
  const unasked = rows.filter(({ skipReason }) => skipReason === "no_assignee_for_step").length;
  const everyone = Math.max(1, decided.length + open + unasked);
  const needed = isUnneeded(rows) ? 0 : rule.needed === "all" ? everyone : rule.needed;
  return { status: statusOf({ approved, open, needed }), approved, rejected, open, needed };
}

/**
 * The steps with the approval's undecided ones skipped, once it is approved or rejected: their
 * answers can no longer change it.
 */
export function closeDecidedApproval(
  rule: ApprovalRule | null | undefined,
  progress: readonly RunStep[],
  now: Date,
): RunStep[] {
  if (!rule || approvalStateOf(rule, progress).status === "pending") return [...progress];
  return progress.map((row) =>
    rule.steps.includes(row.stepKey) && OPEN_STATUSES.has(row.status)
      ? { ...row, status: "step_skipped", skipReason: "approval_already_decided", finishedAt: now }
      : row,
  );
}

/** The deciders who must decide again when one of them does: all whose yes does not stand. */
export function decidersWithoutYes(
  rule: ApprovalRule,
  progress: readonly StepStanding[],
): string[] {
  const lacksYes = ({ status, result, skipReason }: StepStanding) =>
    skipReason === "approval_already_decided" ||
    (status === "step_completed" && result?.code !== rule.approvedBy);
  return progress
    .filter((row) => rule.steps.includes(row.stepKey) && lacksYes(row))
    .map(({ stepKey }) => stepKey);
}

/** Whether the conditions left nobody to ask, so nothing stands in the way of a yes. */
function isUnneeded(deciders: readonly StepStanding[]): boolean {
  const isLeftOut = ({ status, skipReason }: StepStanding) =>
    skipReason === "condition_not_met" || status === "step_not_reached";
  return (
    deciders.every(isLeftOut) &&
    deciders.some(({ skipReason }) => skipReason === "condition_not_met")
  );
}

const OPEN_STATUSES: ReadonlySet<RunStep["status"]> = new Set([
  "step_waiting_to_start",
  "step_awaiting_task_completion",
]);

function statusOf({
  approved,
  open,
  needed,
}: Pick<ApprovalState, "approved" | "open" | "needed">): ApprovalStatus {
  if (approved >= needed) return "approved";
  return approved + open < needed ? "rejected" : "pending";
}
