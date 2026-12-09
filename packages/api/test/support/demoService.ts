import type { Orm } from "@getbroccoli/sdk/db";

import { createDemoService } from "../../src/modules/demo";
import { deleteAllEmployees } from "./deleteAllEmployees";
import type { ModuleTestParts } from "./moduleTestParts";
import { testTransactor } from "./testTransactor";

/** The demo service on `orm`; an optional module's tests pass the reset it composes. */
export function demoService(
  orm: Orm,
  { deleteAllEmployees: deleteAll = deleteAllEmployees(orm) }: ModuleTestParts = {},
) {
  const transact = testTransactor(orm);
  return createDemoService({ orm, transact, deleteAllEmployees: deleteAll });
}
