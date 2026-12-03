import type { Orm } from "@broccoli/sdk/db";
import type { Employees } from "@broccoli/sdk/employees";

import { createEmployeesHandle } from "../../src/modules/employees";

/** The employees handle other modules get, on `orm`. */
export function employeesHandle(orm: Orm): Employees {
  return createEmployeesHandle({ orm });
}
