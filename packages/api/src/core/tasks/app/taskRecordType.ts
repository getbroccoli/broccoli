import { parseUuid } from "@broccoli/sdk";
import type { Orm } from "@broccoli/sdk/db";
import type { RecordTypeRegistration } from "@broccoli/sdk/records";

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
      read: (db, ids) =>
        taskRepository(db).findFieldValues(ids.flatMap((id) => parseUuid(id) ?? [])),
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
