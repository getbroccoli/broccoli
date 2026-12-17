import { MANAGER_APPROVAL, OWNER_APPROVAL } from "@getbroccoli/sdk/approvals";

import type { AssigneeRule, ProcessDefinition } from "./processDefinition";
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
  Record<Exclude<AssigneeRule["kind"], "record_employee">, string | null>
> & {
  record_employee?: Readonly<Record<string, string | null>>;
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
  rule: AssigneeRule,
  candidates: AssigneeCandidates,
): ResolvedAssignee | null {
  const employeeId =
    rule.kind === "record_employee"
      ? (candidates.record_employee?.[rule.field] ?? null)
      : candidates[rule.kind];
  if (employeeId !== null) {
    return { employeeId, note: null };
  }
  const fallback = rule.otherwise ? resolveAssignee(rule.otherwise, candidates) : null;
  if (fallback && rule.kind === "subjects_manager" && rule.otherwise?.kind === "workspace_owner") {
    return { ...fallback, note: "assignee_is_owner_because_subject_has_no_manager" };
  }
  return fallback;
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
export function fieldsOfRule(assignee: AssigneeRule): string[] {
  const fields: string[] = [];
  for (let rule: AssigneeRule | undefined = assignee; rule; rule = rule.otherwise) {
    if (rule.kind === "record_employee") fields.push(rule.field);
  }
  return fields;
}
