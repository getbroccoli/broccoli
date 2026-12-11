import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { ResetPart } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createDocumentSetupService } from "../../src/modules/documents";
import { processService } from "./processService";
import { employeeSetup } from "./statelessServices";
import { taskService } from "./taskService";

/** Deletes every employee and resets processes, tasks and the optional modules' parts, as startup composes it. */
export function deleteAllEmployees(
  orm: Orm,
  { resetParts = [] }: { resetParts?: readonly ResetPart[] } = {},
) {
  const tasks = taskService(orm);
  const processes = processService(orm);
  const documents = createDocumentSetupService();
  return async (ctx: SecurityContext, tx: Tx) => {
    for (const part of resetParts) await part.lock?.(ctx, tx);
    await processes.lockProcesses(ctx, tx);
    await tasks.lockTasks(ctx, tx);
    await documents.deleteAll(ctx, tx);
    await employeeSetup.deleteAllEmployees(ctx, tx);
    for (const part of resetParts) await part.reset(ctx, tx);
    await processes.resetProcesses(ctx, tx);
    await tasks.resetTasks(ctx, tx);
  };
}
