import type { Orm } from "@getbroccoli/sdk/db";
import type { DemoPart } from "@getbroccoli/sdk/module";

import { createDemoFillService } from "../../src/modules/demo";
import { employeesHandle } from "./employeesHandle";
import { taskService } from "./taskService";

/** The demo fill on `orm`, with the parts optional modules add to the demo company. */
export function demoFillService(
  orm: Orm,
  { demoParts = [] }: { demoParts?: readonly DemoPart[] } = {},
) {
  return createDemoFillService({
    demoParts,
    tasks: taskService(orm),
    employees: employeesHandle(orm),
  });
}
