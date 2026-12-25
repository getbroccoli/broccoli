import type { Orm } from "@getbroccoli/sdk/db";

import { createDemoService } from "../../src/modules/demo";
import { clearWorkspace } from "./clearWorkspace";
import type { ModuleTestParts } from "./moduleTestParts";
import { testTransactor } from "./testTransactor";

/** The demo service on `orm`; an optional module's tests pass the reset it composes. */
export function demoService(
  orm: Orm,
  { clearWorkspace: clear = clearWorkspace(orm) }: ModuleTestParts = {},
) {
  const transact = testTransactor(orm);
  return createDemoService({ orm, transact, clearWorkspace: clear });
}
