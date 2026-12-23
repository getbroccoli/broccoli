import type { TaskResultInput } from "../graphql";
import type { TaskDecisionItem } from "./taskActions";
import type { TaskDecisionDraft } from "./taskDecisionDrafts";

export type ItemChoice = "approved" | "rejected";

/** Where one item's decision stands; REASON_NEEDED is a rejection still missing its reason. */
export type ItemState = "TO_DECIDE" | "APPROVED" | "REJECTED" | "REASON_NEEDED";

export interface DecisionRules {
  requireRejectReason: boolean;
  commentRequired: boolean;
}

/** The decision as it opens: a saved draft's answers for these items, otherwise nothing decided. */
export function startDecision(
  items: readonly TaskDecisionItem[],
  saved: TaskDecisionDraft | null,
): TaskDecisionDraft {
  const choices: TaskDecisionDraft["choices"] = {};
  const reasons: TaskDecisionDraft["reasons"] = {};
  for (const { position } of items) {
    const choice = saved?.choices[position];
    const reason = saved?.reasons[position];
    if (choice) choices[position] = choice;
    if (reason) reasons[position] = reason;
  }
  return { choices, reasons, comment: saved?.comment ?? "" };
}

/** Approves the items still to decide; a rejection stays. */
export function approveUndecided(
  items: readonly TaskDecisionItem[],
  draft: TaskDecisionDraft,
): TaskDecisionDraft {
  const choices = Object.fromEntries(
    items.map(({ position }) => [position, draft.choices[position] ?? "approved"]),
  );
  return { ...draft, choices };
}

export function itemStateOf(
  { position }: TaskDecisionItem,
  { choices, reasons }: TaskDecisionDraft,
  { requireRejectReason }: DecisionRules,
): ItemState {
  const choice = choices[position];
  if (!choice) return "TO_DECIDE";
  if (choice === "approved") return "APPROVED";
  return requireRejectReason && !reasons[position]?.trim() ? "REASON_NEEDED" : "REJECTED";
}

export function decidedCount(
  items: readonly TaskDecisionItem[],
  draft: TaskDecisionDraft,
  rules: DecisionRules,
): number {
  return items.filter((item) => DECIDED.has(itemStateOf(item, draft, rules))).length;
}

export function canSubmitItems(
  items: readonly TaskDecisionItem[],
  draft: TaskDecisionDraft,
  rules: DecisionRules,
): boolean {
  return (
    items.every(({ readable }) => readable !== false) &&
    decidedCount(items, draft, rules) === items.length &&
    (!rules.commentRequired || draft.comment.trim() !== "")
  );
}

/** The API's input for a decision `canSubmitItems` passed. */
export function itemResults(
  items: readonly TaskDecisionItem[],
  { choices, reasons, comment }: TaskDecisionDraft,
): TaskResultInput {
  return {
    items: items.map(({ position }) => {
      const code = choices[position]!;
      const reason = code === "rejected" ? reasons[position]?.trim() : undefined;
      return { position, code, ...(reason ? { comment: reason } : {}) };
    }),
    comment: comment.trim() || null,
  };
}

const DECIDED: ReadonlySet<ItemState> = new Set<ItemState>(["APPROVED", "REJECTED"]);
