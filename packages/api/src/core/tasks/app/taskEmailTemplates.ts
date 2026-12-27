import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { EmailTemplate } from "../../../integrations/mail";
import { taskRepository } from "../db";
import { resultLabel, resultText, type Task } from "../domain";
import type { ReadTaskDecisionItems } from "./taskDecisionItems";
import { TASK_ASSIGNED_TEMPLATE, type TaskAssignedValues } from "./taskAssigned.email";
import { TASK_DECIDED_FOR_TEMPLATE, type TaskDecidedForValues } from "./taskDecidedFor.email";
import { TASK_DONE_TEMPLATE, type TaskDoneValues } from "./taskDone.email";
import { TASK_OVERDUE_TEMPLATE, type TaskOverdueValues } from "./taskOverdue.email";
import type { ReadOutcomeLabels } from "./taskService";

import type { TaskEmailContext } from "./taskEmailContext";

/** A task email, and how to read its values for one recipient; null drops it. */
interface TaskEmail<Values> {
  template: EmailTemplate<Values & TaskEmailContext>;
  readValues(
    taskId: string,
    recipientEmployeeId: string,
  ): Promise<{ values: Values; senderName: string | null } | null>;
}

/** Employees' full names by id, as the employees module reads them. */
export type ReadEmployeeNames = (ids: readonly string[]) => Promise<Map<string, string>>;

/**
 * The emails tasks registers for notify steps; each reads the task as it is now and drops it
 * when the task is gone or its recipient no longer sees it.
 */
export function taskEmailTemplates({
  orm,
  readEmployeeNames,
  readOutcomeLabels,
  readRecipientSecurity = () => Promise.resolve(null),
  readTaskDecisionItems = () => Promise.resolve(new Map()),
}: {
  orm: Orm;
  readEmployeeNames: ReadEmployeeNames;
  readOutcomeLabels: ReadOutcomeLabels;
  /** The recipient's own rights, for reading item titles in an item approval email. */
  readRecipientSecurity?: (employeeId: string) => Promise<SecurityContext | null>;
  readTaskDecisionItems?: ReadTaskDecisionItems;
}): {
  "tasks.task_assigned": TaskEmail<TaskAssignedValues>;
  "tasks.task_done": TaskEmail<TaskDoneValues>;
  "tasks.task_overdue": TaskEmail<TaskOverdueValues>;
  "tasks.task_decided_for": TaskEmail<TaskDecidedForValues>;
} {
  const assigned: TaskEmail<TaskAssignedValues> = {
    template: TASK_ASSIGNED_TEMPLATE,
    async readValues(taskId, recipientEmployeeId) {
      const task = await readVisible(orm, taskId, recipientEmployeeId);
      if (!task) return null;
      const { id, title, description, dueDate, askedByEmployeeId, resultForm } = task;
      const names = await readEmployeeNames(askedByEmployeeId ? [askedByEmployeeId] : []);
      const askedByName = askedByEmployeeId ? (names.get(askedByEmployeeId) ?? null) : null;
      return {
        values: {
          taskId: id,
          title,
          description,
          dueDate,
          askedByName,
          asksForDecision: resultForm !== null,
        },
        senderName: askedByName,
      };
    },
  };
  const done: TaskEmail<TaskDoneValues> = {
    template: TASK_DONE_TEMPLATE,
    async readValues(taskId, recipientEmployeeId) {
      const task = await readVisible(orm, taskId, recipientEmployeeId);
      if (task?.status !== "done" || !task.doneAt || !task.doneByEmployeeId) return null;
      const doneByName = (await readEmployeeNames([task.doneByEmployeeId])).get(
        task.doneByEmployeeId,
      );
      if (!doneByName) return null;
      const outcomeLabels = await readOutcomeLabels(orm, task.id);
      const shown = await doneResultOf(task, doneByName, outcomeLabels, recipientEmployeeId, {
        readRecipientSecurity,
        readTaskDecisionItems,
      });
      if (!shown) return null;
      return {
        values: {
          taskId: task.id,
          title: task.title,
          doneByName,
          doneAt: task.doneAt,
          result: shown.result,
          details: shown.details,
          outcome: shown.outcome,
        },
        senderName: doneByName,
      };
    },
  };
  const overdue: TaskEmail<TaskOverdueValues> = {
    template: TASK_OVERDUE_TEMPLATE,
    async readValues(taskId, recipientEmployeeId) {
      const task = await readVisible(orm, taskId, recipientEmployeeId);
      if (task?.status !== "to_do" || !task.dueDate) return null;
      const { id, title, dueDate } = task;
      return { values: { taskId: id, title, dueDate }, senderName: null };
    },
  };
  const decidedFor: TaskEmail<TaskDecidedForValues> = {
    template: TASK_DECIDED_FOR_TEMPLATE,
    async readValues(taskId, recipientEmployeeId) {
      const task = await readVisible(orm, taskId, recipientEmployeeId);
      if (
        task?.status !== "done" ||
        !task.doneByEmployeeId ||
        task.doneByEmployeeId === task.assigneeEmployeeId
      ) {
        return null;
      }
      const { result, resultForm } = task;
      if (!result?.comment || !resultForm) return null;
      const doneByName = (await readEmployeeNames([task.doneByEmployeeId])).get(
        task.doneByEmployeeId,
      );
      if (!doneByName) return null;
      const outcomeLabels = await readOutcomeLabels(orm, task.id);
      const outcome = outcomeLabels.get(result.code) ?? resultLabel(resultForm, result.code);
      return {
        values: {
          taskId: task.id,
          title: task.title,
          doneByName,
          outcome,
          comment: result.comment,
        },
        senderName: doneByName,
      };
    },
  };
  return {
    "tasks.task_assigned": assigned,
    "tasks.task_done": done,
    "tasks.task_overdue": overdue,
    "tasks.task_decided_for": decidedFor,
  };
}

async function doneResultOf(
  task: Task,
  doneByName: string,
  outcomeLabels: ReadonlyMap<string, string>,
  recipientEmployeeId: string,
  {
    readRecipientSecurity,
    readTaskDecisionItems,
  }: {
    readRecipientSecurity: (employeeId: string) => Promise<SecurityContext | null>;
    readTaskDecisionItems: ReadTaskDecisionItems;
  },
): Promise<{ result: string | null; details: string[]; outcome: string | null } | null> {
  const result = task.result;
  if (!result) return { result: null, details: [], outcome: null };
  const form = task.resultForm!;
  const label = outcomeLabels.get(result.code) ?? resultLabel(form, result.code);
  if (form.kind !== "items") {
    return {
      result: resultText(form, result, outcomeLabels),
      details: [],
      outcome: outcomeLabels.get(result.code) ?? null,
    };
  }
  const ctx = await readRecipientSecurity(recipientEmployeeId);
  if (!ctx) return null;
  const reading = (await readTaskDecisionItems(ctx, [task.id], "REJECTED_TITLES_FOR_EMAIL")).get(
    task.id,
  );
  if (!reading) return null;
  const { items, approvedCount, totalCount } = reading;
  const decidedCount = result.code === "rejected" ? totalCount - approvedCount : approvedCount;
  const rejections = items
    .filter((item) => item.readable && item.code === "rejected")
    .map((item) => {
      const title = item.title || `Item ${item.position}`;
      return item.comment ? `${title}: ${item.comment}` : title;
    });
  const firstName = doneByName.split(/\s+/)[0] ?? doneByName;
  return {
    // "Partly approved: 2 of 3", then "Taxi: No receipt" and "Mia: Thanks, the rest are fine."
    result: `${label}: ${decidedCount} of ${totalCount}`,
    details: result.comment ? [...rejections, `${firstName}: ${result.comment}`] : rejections,
    outcome: outcomeLabels.get(result.code) ?? label,
  };
}

/** The task, if the employee holds it or asked for it. */
async function readVisible(orm: Orm, taskId: string, employeeId: string): Promise<Task | null> {
  const id = parseUuid(taskId);
  const [task] = id ? await taskRepository(orm).findByIds([id]) : [];
  return task?.isVisibleTo(employeeId) ? task : null;
}
