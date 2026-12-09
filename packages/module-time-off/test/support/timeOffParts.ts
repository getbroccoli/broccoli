import type { Orm } from "@getbroccoli/sdk/db";

import {
  demoFillService as demoFillWithParts,
  employeesHandle,
  recordsHandle,
} from "@getbroccoli/api/testing";

import { timeOffParts } from "../../src";
import { timeOffService } from "./timeOffService";

/** What time off adds to the modules it extends, on `orm`, with the engine of `timeOffService`. */
export function timeOffTestParts(orm: Orm) {
  return timeOffParts({
    timeOff: timeOffService(orm),
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
}

/** The demo fill on `orm`, turning time off on for "England and Wales" terms, then `demoParts`. */
export function demoFillService(
  orm: Orm,
  { demoParts = [] }: NonNullable<Parameters<typeof demoFillWithParts>[1]> = {},
) {
  return demoFillWithParts(orm, { demoParts: [timeOffTestParts(orm).demo, ...demoParts] });
}
