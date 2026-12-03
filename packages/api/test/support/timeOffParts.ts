import type { Orm } from "@broccoli/sdk/db";

import { createDemoFillService } from "../../src/modules/demo";
import { timeOffParts } from "../../src/modules/timeOff";
import { employeesHandle } from "./employeesHandle";
import { recordsHandle } from "./recordsHandle";
import { taskService } from "./taskService";
import { timeOffService } from "./timeOffService";

/** What time off adds to the modules it extends, on `orm`, with the engine of `timeOffService`. */
export function timeOffTestParts(orm: Orm) {
  return timeOffParts({
    orm,
    timeOff: timeOffService(orm),
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
}

/** The demo fill on `orm`, turning time off on for "England and Wales" terms. */
export function demoFillService(orm: Orm) {
  return createDemoFillService({
    demoParts: [timeOffTestParts(orm).demo],
    tasks: taskService(orm),
  });
}
