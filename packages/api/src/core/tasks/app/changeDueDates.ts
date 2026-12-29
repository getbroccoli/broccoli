import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createRecordHistoryService } from "../../records";
import { taskRepository } from "../db";
import type { TaskCause } from "./createTasks";

export interface DueDateChange {
  taskId: string;
  dueDate: CalendarDate | null;
}

/** Moves open tasks' due dates in `tx`, each with a line in its history; the caller authorizes. */
export async function changeDueDates(
  ctx: SecurityContext,
  tx: Tx,
  { changes, cause }: { changes: readonly DueDateChange[]; cause: TaskCause },
): Promise<void> {
  const tasks = taskRepository(tx);
  const dueDateOf = new Map(changes.map(({ taskId, dueDate }) => [taskId, dueDate]));
  const records = [];
  for (const task of await tasks.lockByIds([...dueDateOf.keys()])) {
    const saved = await tasks.saveDueDate(task.withDueDate(dueDateOf.get(task.id) ?? null));
    records.push({
      recordId: task.id,
      changes: [{ field: "dueDate", oldValue: task.dueDate, newValue: saved.dueDate }],
    });
  }
  if (records.length === 0) return;
  await createRecordHistoryService().append(ctx, tx, {
    recordType: "task",
    operation: "UPDATED",
    cause,
    records,
  });
}
