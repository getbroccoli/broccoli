import type { Orm } from "@getbroccoli/sdk/db";
import type { ResetPart } from "@getbroccoli/sdk/module";

import { createClearWorkspace } from "../../src/modules";
import { documentRecords } from "./documentService";
import { processService } from "./processService";
import { taskService } from "./taskService";

/** The workspace reset on `orm`, with the parts of an optional module's tests. */
export function clearWorkspace(
  orm: Orm,
  { resetParts = [] }: { resetParts?: readonly ResetPart[] } = {},
) {
  return createClearWorkspace({
    processes: processService(orm),
    tasks: taskService(orm),
    records: documentRecords(orm),
    resets: resetParts,
  });
}
