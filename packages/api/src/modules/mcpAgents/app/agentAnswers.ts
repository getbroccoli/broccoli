import type { PermissionProfile } from "@broccoli/sdk/security";

import { resultLabel, type Task } from "../../../core/tasks";

/** What the MCP tools answer: the shapes agents read, and how Broccoli's records become them. */

/** What an agent hears when its person has no employee record. */
export const NO_EMPLOYEE = "You have no employee record in Broccoli.";

export interface WhoAmI {
  email: string;
  permissionProfiles: PermissionProfile[];
  employee: Person | null;
  manager: Person | null;
  today: string;
}

export interface Person {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  jobTitle: string | null;
}

export interface PeoplePage {
  people: Person[];
  /** Pass as `after` for the next page; null on the last one. */
  nextCursor: string | null;
}

/** A task to decide on a card: its facts, its options and the card's one-time token. */
export interface ApprovalCardAnswer {
  card: ApprovalCard;
  /** For the card only; never shown to the model. */
  token: string;
  expiresAt: string;
}

export interface ApprovalCard {
  taskId: string;
  title: string;
  description: string | null;
  askedBy: string | null;
  dueOn: string | null;
  options: { code: string; label: string; commentRequired: boolean }[];
  link: string;
}

export interface ApprovalDecisionInput {
  taskId: string;
  cardToken: string;
  resultCode: string;
  comment?: string;
}

export interface DecidedTask {
  taskId: string;
  status: "DONE";
  result: { label: string; comment: string | null };
}

export interface AgentTasks {
  needsYou: AgentTask[];
  waitingOnOthers: AgentTask[];
  resolvedRecently: AgentTask[];
  reason: string | null;
}

export interface AgentTask {
  taskId: string;
  /** Whether `show_approval` shows a card for it: the caller's own open task to decide. */
  decidable: boolean;
  title: string;
  description: string | null;
  dueOn: string | null;
  status: "TO_DO" | "DONE" | "CANCELLED";
  askedBy: string | null;
  assignee: string | null;
  link: string;
  result: { label: string; comment: string | null } | null;
  cancelReason: string | null;
}

const TASK_STATUSES = {
  to_do: "TO_DO",
  done: "DONE",
  cancelled: "CANCELLED",
} as const satisfies Record<Task["status"], AgentTask["status"]>;

export function agentTaskOf(
  task: Task,
  {
    names,
    origin,
    employeeId,
  }: { names: ReadonlyMap<string, string>; origin: string; employeeId: string },
): AgentTask {
  return {
    taskId: task.id,
    decidable: task.isDecidableBy(employeeId),
    title: task.title,
    description: task.description,
    dueOn: task.dueDate,
    status: TASK_STATUSES[task.status],
    askedBy: task.askedByEmployeeId ? (names.get(task.askedByEmployeeId) ?? null) : null,
    assignee: names.get(task.assigneeEmployeeId) ?? null,
    link: `${origin}/tasks/${task.id}`,
    result:
      task.result && task.resultForm
        ? { label: resultLabel(task.resultForm, task.result.code), comment: task.result.comment }
        : null,
    cancelReason: task.cancelReason,
  };
}

/** The card for a task with a result form, which the caller already checked. */
export function approvalCardOf(
  task: Task,
  { names, origin }: { names: ReadonlyMap<string, string>; origin: string },
): ApprovalCard {
  return {
    taskId: task.id,
    title: task.title,
    description: task.description,
    askedBy: task.askedByEmployeeId ? (names.get(task.askedByEmployeeId) ?? null) : null,
    dueOn: task.dueDate,
    options: task.resultForm!.options.map(({ code, label, commentRequired }) => ({
      code,
      label,
      commentRequired,
    })),
    link: `${origin}/tasks/${task.id}`,
  };
}

/** A task an agent's card decided, as the card shows it. */
export function decidedTaskOf(task: Task): DecidedTask {
  return {
    taskId: task.id,
    status: "DONE",
    result: {
      label: resultLabel(task.resultForm!, task.result!.code),
      comment: task.result!.comment,
    },
  };
}
