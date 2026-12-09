import type { Transact } from "@getbroccoli/sdk/db";

import type { DemoPart } from "../../src/modules/demo";
import type { createImportServices, SetupPart } from "../../src/modules/imports";

/** What an optional module's tests add to the imports, setup, the demo and a workspace reset, as startup composes them. */
export interface ModuleTestParts {
  /** Transactions whose committed events reach the module's handlers. */
  transact?: Transact;
  setupParts?: readonly SetupPart[];
  demoParts?: readonly DemoPart[];
  deleteAllEmployees?: Parameters<typeof createImportServices>[0]["deleteAllEmployees"];
}
