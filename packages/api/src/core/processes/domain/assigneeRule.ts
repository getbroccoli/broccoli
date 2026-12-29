import { MANAGER_APPROVAL, OWNER_APPROVAL } from "@getbroccoli/sdk/approvals";

import type { ProcessDefinition, StepAssigneeRule } from "./processDefinition";
import { taskStepsOf } from "./processDefinition";

export const ASSIGNEE_NOTES = [
  "assignee_is_owner_because_subject_has_no_manager",
  "assignee_is_owner_because_requester_cannot_decide",
  "assignee_is_admin_because_requester_cannot_decide",
  "assignee_is_requester_because_no_other_approver",
] as const;
export type AssigneeNote = (typeof ASSIGNEE_NOTES)[number];

/** The person a step's task goes to, and why, when it is not the obvious one. */
export interface ResolvedAssignee {
  employeeId: string;
  note: AssigneeNote | null;
}

/** The person each assignee kind names for one run; a record's employees by field, when read. */
export type AssigneeCandidates = Readonly<
  Record<Exclude<StepAssigneeRule["kind"], "record_employee" | "process_role">, string | null>
> & {
  record_employee?: Readonly<Record<string, string | null>>;
  /** Who holds each of the process's roles, by role key; one whose person was removed is left out. */
  process_role?: Readonly<Record<string, string>>;
  /** The earliest-created other ADMIN, for the built-in approval chain; null when there is none. */
  other_admin?: string | null;
  /** Whether the approval's requester has a login, so the chain can fall back to them. */
  requester_can_sign_in?: boolean;
};

/**
 * Follows a step's assignee rule and its fallbacks to the first kind with a person; null when none
 * has one, so the step is skipped.
 */
export function resolveAssignee(
  rule: StepAssigneeRule,
  candidates: AssigneeCandidates,
): ResolvedAssignee | null {
  const employeeId = candidateOf(rule, candidates);
  if (employeeId !== null) {
    return { employeeId, note: null };
  }
  const fallback = rule.otherwise ? resolveAssignee(rule.otherwise, candidates) : null;
  if (fallback && rule.kind === "subjects_manager" && rule.otherwise?.kind === "workspace_owner") {
    return { ...fallback, note: "assignee_is_owner_because_subject_has_no_manager" };
  }
  return fallback;
}

function candidateOf(rule: StepAssigneeRule, candidates: AssigneeCandidates): string | null {
  switch (rule.kind) {
    case "record_employee":
      return candidates.record_employee?.[rule.field] ?? null;
    case "process_role":
      return candidates.process_role?.[rule.role] ?? null;
    default:
      return candidates[rule.kind];
  }
}

/** Who decides a built-in approval, and the requester whose own request it is. */
interface ApprovalAssigneeInput {
  processKey: string;
  candidates: AssigneeCandidates;
  requesterEmployeeId: string | null;
}

/**
 * Walks a built-in approval's chain, skipping the requester: manager, owner, another admin, then
 * the requester when they can sign in; or owner, another admin, then the requester for owner
 * approval.
 */
export function resolveApprovalAssignee(input: ApprovalAssigneeInput): ResolvedAssignee | null {
  const first = firstApprovalAssignee(input);
  if (first !== null) return first ?? null;
  const { candidates, requesterEmployeeId: requester } = input;
  const otherAdmin = candidates.other_admin ?? null;
  if (otherAdmin && otherAdmin !== requester && otherAdmin !== candidates.workspace_owner) {
    return { employeeId: otherAdmin, note: "assignee_is_admin_because_requester_cannot_decide" };
  }
  return requester && candidates.requester_can_sign_in
    ? { employeeId: requester, note: "assignee_is_requester_because_no_other_approver" }
    : null;
}

/** Whether a built-in approval's manager and owner are nobody but the requester, so it needs a fallback. */
export function approvalNeedsFallback(input: ApprovalAssigneeInput): boolean {
  return firstApprovalAssignee(input) === null;
}

/** The manager or owner who decides; null when neither is someone else; undefined for a custom process. */
function firstApprovalAssignee({
  processKey,
  candidates,
  requesterEmployeeId: requester,
}: ApprovalAssigneeInput): ResolvedAssignee | null | undefined {
  const owner = candidates.workspace_owner;
  if (processKey === MANAGER_APPROVAL) {
    const manager = candidates.subjects_manager;
    if (manager && manager !== requester) return { employeeId: manager, note: null };
    if (!owner || owner === requester) return null;
    return {
      employeeId: owner,
      note: manager
        ? "assignee_is_owner_because_requester_cannot_decide"
        : "assignee_is_owner_because_subject_has_no_manager",
    };
  }
  if (processKey === OWNER_APPROVAL) {
    return owner && owner !== requester ? { employeeId: owner, note: null } : null;
  }
  return undefined;
}

/** The record's employee fields the task steps' assignees name, fallbacks included. */
export function recordEmployeeFields({ steps }: ProcessDefinition): string[] {
  return taskStepsOf(steps).flatMap(({ task }) => fieldsOfRule(task.assignee));
}

/** The record's employee fields an assignee rule names, its fallbacks included. */
export function fieldsOfRule(assignee: StepAssigneeRule): string[] {
  return rulesInTurn(assignee).flatMap((rule) =>
    rule.kind === "record_employee" ? [rule.field] : [],
  );
}

/** The process's roles an assignee rule names, its fallbacks included. */
export function rolesOfRule(assignee: StepAssigneeRule): string[] {
  return rulesInTurn(assignee).flatMap((rule) => (rule.kind === "process_role" ? [rule.role] : []));
}

/** The rule, then each of its fallbacks. */
function rulesInTurn(assignee: StepAssigneeRule): StepAssigneeRule[] {
  return [assignee, ...(assignee.otherwise ? rulesInTurn(assignee.otherwise) : [])];
}
