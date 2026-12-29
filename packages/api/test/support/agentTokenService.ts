import type { Orm, Transact } from "@getbroccoli/sdk/db";

import { createAgentTokenService } from "../../src/core/agentAccess";
import { createLogger } from "../../src/core/logger";
import { testTransactor } from "./testTransactor";

const AREAS = [
  { id: "acme.example", name: "Example" },
  { id: "employees", name: "People" },
  { id: "sandboxes", name: "Sandboxes" },
];

/** People's agent tokens on `orm`, offering the example, People and Sandboxes areas, with a silent logger. */
export const agentTokenService = (
  orm: Orm,
  { transact = testTransactor(orm) }: { transact?: Transact } = {},
) => createAgentTokenService({ orm, transact, logger: createLogger("silent"), areas: AREAS });
