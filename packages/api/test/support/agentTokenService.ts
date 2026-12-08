import type { Orm, Transact } from "@broccoli/sdk/db";

import { createAgentTokenService } from "../../src/core/agentAccess";
import type { AgentTokenArea } from "../../src/core/agentAccess/domain";
import { createLogger } from "../../src/core/logger";
import { testTransactor } from "./testTransactor";

const AREAS: AgentTokenArea[] = [
  { id: "timeOff", name: "Time off" },
  { id: "employees", name: "People" },
];

/** People's agent tokens on `orm`, offering Time off and People, with a silent logger. */
export const agentTokenService = (
  orm: Orm,
  {
    transact = testTransactor(orm),
    areas = AREAS,
  }: { transact?: Transact; areas?: AgentTokenArea[] } = {},
) => createAgentTokenService({ orm, transact, logger: createLogger("silent"), areas });
