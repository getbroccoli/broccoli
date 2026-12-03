import type { Orm } from "@broccoli/sdk/db";

import { timeOffParts } from "../../src/modules/timeOff";
import { employeesHandle } from "./employeesHandle";
import { timeOffService } from "./timeOffService";

/** What time off adds to the modules it extends, on `orm`, with the engine of `timeOffService`. */
export function timeOffTestParts(orm: Orm) {
  return timeOffParts({ orm, timeOff: timeOffService(orm), employees: employeesHandle(orm) });
}
