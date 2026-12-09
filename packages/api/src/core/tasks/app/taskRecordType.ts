import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { FieldDescription, RecordTypeRegistration } from "@getbroccoli/sdk/records";

import { taskRepository, tasks } from "../db";

/**
 * How core reads a task's history and custom fields: only its assignee and the person who asked,
 * as for the task, who change its custom fields while it is to do; and how a process reads the
 * task it runs on.
 */
export function taskRecordType(orm: Orm): RecordTypeRegistration {
  return {
    graphqlType: "Task",
    canonicalId: parseUuid,
    loadRecords: async (ids) => {
      const found = await taskRepository(orm).findByIds(ids);
      return new Map(found.map((task) => [task.id, task]));
    },
    readableIds: async (ctx, ids) => {
      const employeeId = ctx.user?.employeeId;
      if (!employeeId) return new Set();
      const found = await taskRepository(orm).findByIds(ids);
      return new Set(found.filter((task) => task.isVisibleTo(employeeId)).map(({ id }) => id));
    },
    editableIds: async (ctx, ids) => {
      const employeeId = ctx.user?.employeeId;
      if (!employeeId) return new Set();
      const found = await taskRepository(orm).findByIds(ids);
      return new Set(found.filter((task) => task.isEditableBy(employeeId)).map(({ id }) => id));
    },
    customFields: {
      label: "Tasks",
      builtInFields: BUILT_IN_FIELDS,
      hasList: false,
      read: async (db, ids) => {
        const found = await taskRepository(db).findWithFieldValues(taskIds(ids));
        return new Map(found.map(({ task, fields }) => [task.id, fields]));
      },
      // The task's own reading rule, in the same query as its values.
      readReadable: async (ctx, db, ids) => {
        const employeeId = ctx.user?.employeeId;
        if (!employeeId) return new Map();
        const found = await taskRepository(db).findWithFieldValues(taskIds(ids));
        return new Map(
          found.flatMap(({ task, fields }) =>
            task.isVisibleTo(employeeId) ? [[task.id, fields] as const] : [],
          ),
        );
      },
      column: tasks.fields,
    },
    // A process on a task is about the task's subject, who gains no access to the task by it.
    processes: {
      readSubjects: async (tx, ids) => {
        const found = await taskRepository(tx).findByIds(ids.flatMap((id) => parseUuid(id) ?? []));
        return new Map(found.map(({ id, subjectEmployeeId }) => [id, subjectEmployeeId]));
      },
      employeeFields: ["assignee", "asker"],
      readEmployees: async (tx, id) => {
        const taskId = parseUuid(id);
        const [task] = taskId ? await taskRepository(tx).findByIds([taskId]) : [];
        return task ? { assignee: task.assigneeEmployeeId, asker: task.askedByEmployeeId } : null;
      },
    },
  };
}

/** The task's own fields, as the panel shows them; Settings lists them as built-in. */
const BUILT_IN_FIELDS: FieldDescription[] = [
  { name: "askedBy", label: "Asked by", kind: "person" },
  { name: "assignee", label: "Assignee", kind: "person" },
  { name: "dueDate", label: "Due date", kind: "date" },
  { name: "status", label: "Status", kind: "choice" },
  { name: "title", label: "Title", kind: "text" },
];

function taskIds(ids: readonly string[]): string[] {
  return ids.flatMap((id) => parseUuid(id) ?? []);
}
