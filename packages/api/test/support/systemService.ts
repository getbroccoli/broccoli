import type { Orm } from "@getbroccoli/sdk/db";

import type { Mode } from "../../src/core/env";
import { createLogger } from "../../src/core/logger";
import { createSystemService } from "../../src/modules/system";
import { deleteAllEmployees } from "./deleteAllEmployees";
import type { ModuleTestParts } from "./moduleTestParts";
import { employeeInviteService, importServices } from "./services";
import { testTransactor } from "./testTransactor";

/** The system service on `orm`; an optional module's tests pass what it adds to the imports and reset. */
export function systemService(
  orm: Orm,
  { mode, ...moduleParts }: { mode?: Exclude<Mode, "sandbox"> } & ModuleTestParts = {},
) {
  const invites = employeeInviteService(orm, { mode });
  const imports = importServices(orm, { invites, ...moduleParts });
  const service = createSystemService({
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    addApprovedPeople: imports.addApprovedPeople,
    deleteAllEmployees: moduleParts.deleteAllEmployees ?? deleteAllEmployees(orm),
    deleteFinishedImport: imports.deleteFinishedImport,
  });
  return { ...service, sentJobs: invites.sentJobs };
}

/** The AI settings on `orm` with a temporary data folder; OpenRouter and Broccoli AI both at `url`. */
