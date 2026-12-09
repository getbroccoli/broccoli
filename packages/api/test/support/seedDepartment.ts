import type { Orm } from "@getbroccoli/sdk/db";

import { departmentRepository } from "../../src/modules/employees/db";
import { testTransactor } from "./testTransactor";

/** A department stored as Settings would store it. */
export function seedDepartment(orm: Orm, name: string) {
  return testTransactor(orm)((tx) => departmentRepository(tx).insert(name));
}
