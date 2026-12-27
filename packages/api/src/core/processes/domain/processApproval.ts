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
  progress: readonly Pick<RunStep, "stepKey" | "status" | "result" | "skipReason">[],
): ApprovalState {
  const rows = progress.filter(({ stepKey }) => rule.steps.includes(stepKey));
  const decided = rows.filter(({ status }) => status === "step_completed");
  const approved = decided.filter(({ result }) => result?.code === rule.approvedBy).length;
  const rejected = decided.length - approved;
  const open = rows.filter(({ status }) => OPEN_STATUSES.has(status)).length;
  // Nobody could be asked, so what they had to say stays missing rather than counting as a yes.
  const unasked = rows.filter(({ skipReason }) => skipReason === "no_assignee_for_step").length;
  const needed = rule.needed === "all" ? Math.max(1, decided.length + open + unasked) : rule.needed;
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
