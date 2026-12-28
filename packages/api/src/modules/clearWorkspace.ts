import type { ResetPart } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";

import type { ClearWorkspace } from "../core/instance";
import type { ProcessService } from "../core/processes";
import { recordExportReset } from "../core/records";
import type { TaskService } from "../core/tasks";
import { createDocumentSetupService } from "./documents";
import { createEmployeeSetupService } from "./employees";

const employeeSetup = createEmployeeSetupService();

/** Clears the people and everything about them, in the one order that neither deadlocks nor breaks a reference. */
export function createClearWorkspace({
  processes,
  tasks,
  records,
  resets,
}: {
  processes: Pick<ProcessService, "lockProcesses" | "resetProcesses">;
  tasks: Pick<TaskService, "lockTasks" | "resetTasks">;
  records: Pick<Records, "trusted">;
  resets: readonly ResetPart[];
}): ClearWorkspace {
  const documentSetup = createDocumentSetupService({ records });
  return async (ctx, tx) => {
    // Modules' locks first: turning time off on holds its policies while its allowances wait on employee rows.
    for (const reset of resets) await reset.lock?.(ctx, tx);
    // Then the processes: a run's start locks its process before it creates tasks.
    await processes.lockProcesses(ctx, tx);
    // Then the tasks: a task change can create tasks for employees before it commits.
    await tasks.lockTasks(ctx, tx);
    // Then the documents: one keeps its employee from going, and its bytes go with its row.
    await documentSetup.deleteAll(ctx, tx);
    // Employees next: their assignments, allowances and ledger lines point at the policies.
    await employeeSetup.deleteAllEmployees(ctx, tx);
    for (const reset of resets) await reset.reset(ctx, tx);
    await processes.resetProcesses(ctx, tx);
    await tasks.resetTasks(ctx, tx);
    await recordExportReset.reset(ctx, tx);
  };
}
