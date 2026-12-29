import { ApplicationError } from "@getbroccoli/sdk";
import { MAX_RESULT_COMMENT_LENGTH } from "@getbroccoli/sdk/tasks";

const OUTCOME_LABELS: Readonly<Record<string, string>> = {
  approved: "Approved",
  rejected: "Rejected",
  partly_approved: "Partly approved",
};

/** Trims a decision comment, turning a blank one into null. */
export function normalizeComment(comment: string | null | undefined): string | null {
  return comment?.trim() || null;
}

/** Refuses a missing comment when deciding for someone, and a comment over the limit. */
export function validateDecisionComment(forAssignee: boolean, comment: string | null): void {
  if (forAssignee && comment === null) {
    throw new ApplicationError("INVALID_INPUT", "Add a comment when deciding for someone.", [
      { field: "result.comment", code: "required" },
    ]);
  }
  if (comment !== null && comment.length > MAX_RESULT_COMMENT_LENGTH) {
    throw new ApplicationError(
      "INVALID_INPUT",
      `A comment has at most ${MAX_RESULT_COMMENT_LENGTH} characters.`,
      [{ field: "result.comment", code: "too_long" }],
    );
  }
}

/** How the task's history line reads the decision. */
export function historyReasonOf({
  hasItems,
  code,
  approvedCount,
  total,
  comment,
  forAssignee,
  assigneeNote,
  deciderFirstName,
  assigneeFirstName,
  deciderIsAssignee,
}: {
  hasItems: boolean;
  code: string;
  approvedCount: number;
  total: number;
  comment: string | null;
  forAssignee: boolean;
  assigneeNote: string | null;
  deciderFirstName: string;
  assigneeFirstName: string;
  deciderIsAssignee: boolean;
}): string {
  const label = OUTCOME_LABELS[code] ?? code;
  const decidedCount = code === "rejected" ? total - approvedCount : approvedCount;
  const counts = hasItems ? `${label}: ${decidedCount} of ${total}` : label;
  if (forAssignee) {
    return `${counts} by ${deciderFirstName} for ${assigneeFirstName}${comment ? `: ${comment}` : ""}`;
  }
  if (deciderIsAssignee && assigneeNote === "assignee_is_requester_because_no_other_approver") {
    const decision = hasItems ? counts : label.toLowerCase();
    const base = `${decision} by ${deciderFirstName}, no other approver`;
    return comment ? `${base}: ${comment}` : base;
  }
  if (hasItems) return counts;
  return comment ? `${label} — ${comment}` : label;
}
