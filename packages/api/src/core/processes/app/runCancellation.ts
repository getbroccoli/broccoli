import type { Tx } from "@getbroccoli/sdk/db";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import type { TaskService } from "../../tasks";
import { processRepository } from "../db";
import type { CancelCause, ProcessRun } from "../domain";
import type { RunEndings } from "./runEndings";

/** Cancels the locked run in progress and its open tasks, saves it and tells who follows it. */
export async function cancelRun(
  { tasks, runEndings }: { tasks: TaskService; runEndings: RunEndings },
  tx: Tx,
  run: ProcessRun,
  cancellation: {
    cause: CancelCause;
    reason: string;
    taskReason: string;
    byEmployeeId: string | null;
  },
): Promise<ProcessRun> {
  const { taskReason, ...rest } = cancellation;
  const cancelled = run.cancel({ ...rest, now: new Date() });
  await tasks.cancelInTransaction(PrincipalSecurityContext.system(), tx, {
    taskIds: run.openTaskIds(),
    reason: taskReason,
    cause: { kind: "PROCESS_RUN", ref: run.id },
  });
  await processRepository(tx).saveRun(cancelled);
  await runEndings.publishEnded(tx, [cancelled]);
  return cancelled;
}

/** Cancels the open tasks of steps that a decided approval closed or a repeated step took back. */
export async function dropTasksOfSettledSteps(
  tasks: Pick<TaskService, "cancelInTransaction">,
  tx: Tx,
  {
    run,
    completed,
    doneTasks = new Map(),
  }: { run: ProcessRun; completed: ProcessRun; doneTasks?: ReadonlyMap<string, unknown> },
): Promise<void> {
  const stillOpen = new Set(completed.openTaskIds());
  const taskIds = run.openTaskIds().filter((id) => !doneTasks.has(id) && !stillOpen.has(id));
  if (taskIds.length === 0) return;
  await tasks.cancelInTransaction(PrincipalSecurityContext.system(), tx, {
    taskIds,
    reason: NO_LONGER_NEEDED,
    cause: { kind: "PROCESS_RUN", ref: run.id },
  });
}

/** What the assignee of a task reads once the process went on without it. */
const NO_LONGER_NEEDED = "This was settled without you: the process has moved on.";
