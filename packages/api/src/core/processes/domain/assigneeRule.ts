import type { AssigneeRule, ProcessDefinition } from "./processDefinition";
import { taskStepsOf } from "./processDefinition";

export const ASSIGNEE_NOTES = ["assignee_is_owner_because_subject_has_no_manager"] as const;
export type AssigneeNote = (typeof ASSIGNEE_NOTES)[number];

/** The person a step's task goes to, and why, when it is not the obvious one. */
export interface ResolvedAssignee {
  employeeId: string;
  note: AssigneeNote | null;
}

/** The person each assignee kind names for one run; a record's employees by field, when read. */
export type AssigneeCandidates = Readonly<
  Record<Exclude<AssigneeRule["kind"], "record_employee">, string | null>
> & { record_employee?: Readonly<Record<string, string | null>> };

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
