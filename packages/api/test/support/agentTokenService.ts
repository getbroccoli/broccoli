import type { Orm, Transact } from "@getbroccoli/sdk/db";

import { type AgentTokenArea, createAgentTokenService } from "../../src/core/agentAccess";
import { createLogger } from "../../src/core/logger";
import { testTransactor } from "./testTransactor";

const AREAS: AgentTokenArea[] = [
  { id: "acme.example", name: "Example", accessChoices: ["READ_ONLY", "READ_AND_WRITE"] },
  { id: "employees", name: "People", accessChoices: ["READ_ONLY"] },
  { id: "sandboxes", name: "Sandboxes", accessChoices: ["READ_AND_WRITE"] },
];

/** People's agent tokens on `orm`, offering the example, People and Sandboxes areas, with a silent logger. */
export const agentTokenService = (
  orm: Orm,
  { transact = testTransactor(orm) }: { transact?: Transact } = {},
) => createAgentTokenService({ orm, transact, logger: createLogger("silent"), areas: AREAS });
