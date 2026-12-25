import type { Orm } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";

import { createEmployeesHandle } from "../../src/modules/employees";
import { registeredProfiles } from "./testProfiles";

export { locationRecordType } from "../../src/modules/employees";

/** The employees handle other modules get, on `orm`. */
export function employeesHandle(orm: Orm): Employees {
  return createEmployeesHandle({ orm, profiles: registeredProfiles });
}
