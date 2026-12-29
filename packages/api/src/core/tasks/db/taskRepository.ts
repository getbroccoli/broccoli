import { and, asc, eq, gte, inArray, or } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";
import type { CustomFieldValues } from "@getbroccoli/sdk/customFields";
import type { Task as TaskFields } from "@getbroccoli/sdk/tasks";

import { Task } from "../domain";
import { TASK_COLUMNS, tasks } from "./tasksTable";

/** A task as it is stored before it has an id and timestamps. */
export type NewTaskRow = Omit<TaskFields, "id" | "createdAt" | "updatedAt">;

/** Stored tasks. */
export interface TaskRepository {
  /** Inserts the tasks in batches; returns them in the same order. */
  insert(tasks: readonly NewTaskRow[]): Promise<Task[]>;
  findById(id: string): Promise<Task | null>;
  findByIds(ids: readonly string[]): Promise<Task[]>;
  /** The task with this id, or null, locked until the transaction ends, so the first change wins. */
  lockById(id: string): Promise<Task | null>;
  /** The tasks among these ids, locked in id order until the transaction ends. */
  lockByIds(ids: readonly string[]): Promise<Task[]>;
  /** Every task, locked in id order until the transaction ends. */
  lockAll(): Promise<void>;
  /** Deletes the task. */
  delete(id: string): Promise<void>;
  /** The tasks among these ids, each with its custom field values. */
  findWithFieldValues(ids: readonly string[]): Promise<{ task: Task; fields: CustomFieldValues }[]>;
  /** Writes the task's custom field values. */
  saveFieldValues(id: string, fields: CustomFieldValues): Promise<Task>;
  /** Writes the task's status and the columns that follow it, its result among them. */
  saveStatus(task: Task): Promise<Task>;
  /** Writes an open task's due date. */
  saveDueDate(task: Pick<Task, "id" | "dueDate">): Promise<Task>;
  /**
   * The tasks the employee holds or asked for that are open, or that were done or cancelled
   * at or after `closedSince`.
   */
  listForEmployee(employeeId: string, closedSince: Date): Promise<Task[]>;
  /** The open tasks the employee is assigned on these records of one type, soonest due first. */
  listOpenAssignedOnRecords(
    employeeId: string,
    recordType: string,
    recordIds: readonly string[],
  ): Promise<Task[]>;
  /** Who holds each open task on these records, the first asked first. */
  listOpenHoldersOnRecords(
    recordType: string,
    recordIds: readonly string[],
  ): Promise<{ recordId: string; assigneeEmployeeId: string; since: Date }[]>;
  /** The open tasks of one type on one record, whoever holds them. */
  listOpenOnRecord(type: string, recordType: string, recordId: string): Promise<Task[]>;
}

export function taskRepository(db: Orm | Tx): TaskRepository {
  const orm = ormOf(db);
  return {
    async insert(newTasks) {
      const inserted: Task[] = [];
      for (let start = 0; start < newTasks.length; start += INSERT_BATCH_SIZE) {
        const batch = newTasks.slice(start, start + INSERT_BATCH_SIZE);
        const rows = await orm.insert(tasks).values(batch.map(toRow)).returning(TASK_COLUMNS);
        inserted.push(...rows.map(toTask));
      }
      return inserted;
    },

    async findById(id) {
      const [row] = await orm.select(TASK_COLUMNS).from(tasks).where(eq(tasks.id, id));
      return row ? toTask(row) : null;
    },

    async findByIds(ids) {
      const rows = await orm
        .select(TASK_COLUMNS)
        .from(tasks)
        .where(inArray(tasks.id, [...ids]));
      return rows.map(toTask);
    },

    async lockAll() {
      await orm.select({ id: tasks.id }).from(tasks).orderBy(tasks.id).for("update");
    },

    async lockByIds(ids) {
      if (ids.length === 0) return [];
      const rows = await orm
        .select(TASK_COLUMNS)
        .from(tasks)
        .where(inArray(tasks.id, [...ids]))
        .orderBy(tasks.id)
        .for("update");
      return rows.map(toTask);
    },

    async lockById(id) {
      const [row] = await orm
        .select(TASK_COLUMNS)
        .from(tasks)
        .where(eq(tasks.id, id))
        .for("update");
      return row ? toTask(row) : null;
    },

    async delete(id) {
      await orm.delete(tasks).where(eq(tasks.id, id));
    },

    async findWithFieldValues(ids) {
      if (ids.length === 0) return [];
      const rows = await orm
        .select({ task: TASK_COLUMNS, fields: tasks.fields })
        .from(tasks)
        .where(inArray(tasks.id, [...ids]));
      return rows.map(({ task, fields }) => ({ task: toTask(task), fields }));
    },

    async saveFieldValues(id, fields) {
      const [row] = await orm
        .update(tasks)
        .set({ fields, updatedAt: new Date() })
        .where(eq(tasks.id, id))
        .returning(TASK_COLUMNS);
      return toTask(row!);
    },

    async saveStatus({ id, status, doneAt, doneByEmployeeId, cancelledAt, cancelReason, result }) {
      const [row] = await orm
        .update(tasks)
        .set({
          status,
          doneAt,
          doneByEmployeeId,
          cancelledAt,
          cancelReason,
          resultCode: result?.code ?? null,
          resultComment: result?.comment ?? null,
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, id))
        .returning(TASK_COLUMNS);
      return toTask(row!);
    },

    async saveDueDate({ id, dueDate }) {
      const [row] = await orm
        .update(tasks)
        .set({ dueDate, updatedAt: new Date() })
        .where(eq(tasks.id, id))
        .returning(TASK_COLUMNS);
      return toTask(row!);
    },

    async listForEmployee(employeeId, closedSince) {
      const rows = await orm
        .select(TASK_COLUMNS)
        .from(tasks)
        .where(
          and(
            or(eq(tasks.assigneeEmployeeId, employeeId), eq(tasks.askedByEmployeeId, employeeId)),
            or(
              eq(tasks.status, "to_do"),
              gte(tasks.doneAt, closedSince),
              gte(tasks.cancelledAt, closedSince),
            ),
          ),
        );
      return rows.map(toTask);
    },

    async listOpenAssignedOnRecords(employeeId, recordType, recordIds) {
      if (recordIds.length === 0) return [];
      const rows = await orm
        .select(TASK_COLUMNS)
        .from(tasks)
        .where(
          and(
            eq(tasks.recordType, recordType),
            inArray(tasks.recordId, [...recordIds]),
            eq(tasks.assigneeEmployeeId, employeeId),
            eq(tasks.status, "to_do"),
          ),
        )
        .orderBy(asc(tasks.dueDate), asc(tasks.id));
      return rows.map(toTask);
    },

    async listOpenHoldersOnRecords(recordType, recordIds) {
      if (recordIds.length === 0) return [];
      const rows = await orm
        .select({
          recordId: tasks.recordId,
          assigneeEmployeeId: tasks.assigneeEmployeeId,
          since: tasks.createdAt,
        })
        .from(tasks)
        .where(
          and(
            eq(tasks.recordType, recordType),
            inArray(tasks.recordId, [...recordIds]),
            eq(tasks.status, "to_do"),
          ),
        )
        .orderBy(asc(tasks.createdAt), asc(tasks.id));
      return rows.flatMap(({ recordId, ...holder }) => (recordId ? [{ recordId, ...holder }] : []));
    },

    async listOpenOnRecord(type, recordType, recordId) {
      const rows = await orm
        .select(TASK_COLUMNS)
        .from(tasks)
        .where(
          and(
            eq(tasks.type, type),
            eq(tasks.recordType, recordType),
            eq(tasks.recordId, recordId),
            eq(tasks.status, "to_do"),
          ),
        );
      return rows.map(toTask);
    },
  };
}

type TaskRow = Omit<typeof tasks.$inferSelect, "fields">;

/** Rows per insert, well below Postgres's limit of 65,535 parameters. */
const INSERT_BATCH_SIZE = 1_000;

function toRow({ record, result, ...task }: NewTaskRow) {
  return {
    ...task,
    recordType: record?.recordType ?? null,
    recordId: record?.recordId ?? null,
    resultCode: result?.code ?? null,
    resultComment: result?.comment ?? null,
  };
}

function toTask({ recordType, recordId, resultCode, resultComment, ...row }: TaskRow): Task {
  return Task.restore({
    ...row,
    record: recordType && recordId ? { recordType, recordId } : null,
    result: resultCode === null ? null : { code: resultCode, comment: resultComment },
  });
}
