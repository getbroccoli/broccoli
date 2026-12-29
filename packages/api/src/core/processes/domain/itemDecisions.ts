import { ApplicationError } from "@getbroccoli/sdk";
import { MAX_RESULT_COMMENT_LENGTH } from "@getbroccoli/sdk/tasks";

export const ITEM_DECISION_CODES = ["approved", "rejected"] as const;
export type ItemDecisionCode = (typeof ITEM_DECISION_CODES)[number];

/** One item's answer as the caller gave it. */
export interface ItemDecisionInput {
  position: number;
  code: string;
  comment?: string | null;
}

/** One item's answer, trimmed and checked. */
export interface ParsedItemDecision {
  position: number;
  code: ItemDecisionCode;
  comment: string | null;
}

/** The outcome of a request from its items' answers. */
export function overallOutcomeCode(
  codes: readonly ItemDecisionCode[],
): "approved" | "rejected" | "partly_approved" {
  const approved = codes.filter((code) => code === "approved").length;
  if (approved === codes.length) return "approved";
  return approved === 0 ? "rejected" : "partly_approved";
}

/** Checks a decision answers every item exactly once and gives each rejection its reason when asked. */
export function parseItemDecisions({
  positions,
  decisions,
  requireRejectReason,
}: {
  positions: readonly number[];
  decisions: readonly ItemDecisionInput[];
  requireRejectReason: boolean;
}): ParsedItemDecision[] {
  const expected = new Set(positions);
  const byPosition = new Map<number, ParsedItemDecision>();
  for (const decision of decisions) {
    if (!expected.has(decision.position))
      throw itemRefusal("This task has no such item.", "unknown");
    if (byPosition.has(decision.position)) {
      throw itemRefusal("Decide each item once.", "duplicate");
    }
    if (!ITEM_DECISION_CODES.includes(decision.code as ItemDecisionCode)) {
      throw itemRefusal("Choose Approve or Reject for every item.", "invalid");
    }
    const comment = decision.comment?.trim() || null;
    if (comment !== null && comment.length > MAX_RESULT_COMMENT_LENGTH) {
      throw itemRefusal(
        `A comment has at most ${MAX_RESULT_COMMENT_LENGTH} characters.`,
        "too_long",
      );
    }
    if (requireRejectReason && decision.code === "rejected" && comment === null) {
      throw itemRefusal("Add a reason to reject an item.", "reason_required");
    }
    byPosition.set(decision.position, {
      position: decision.position,
      code: decision.code as ItemDecisionCode,
      comment,
    });
  }
  if (positions.some((position) => !byPosition.has(position))) {
    throw itemRefusal("Decide every item.", "missing");
  }
  return positions.map((position) => byPosition.get(position)!);
}

function itemRefusal(message: string, code: string): ApplicationError {
  return new ApplicationError("INVALID_INPUT", message, [{ field: "items", code }]);
}
