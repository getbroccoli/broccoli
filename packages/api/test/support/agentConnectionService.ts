import type { Orm, Transact } from "@getbroccoli/sdk/db";

import { createAgentConnectionService } from "../../src/core/agentAccess";
import { createLogger } from "../../src/core/logger";
import { testTransactor } from "./testTransactor";

/** People's agent connections on `orm`, with a silent logger. */
export const agentConnectionService = (
  orm: Orm,
  { transact = testTransactor(orm) }: { transact?: Transact } = {},
) =>
  createAgentConnectionService({
    orm,
    transact,
    logger: createLogger("silent"),
  });
