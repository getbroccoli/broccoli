import type { Orm, Transact } from "@broccoli/sdk/db";

import { createAgentActivityService } from "../../src/core/agentAccess";
import { createLogger } from "../../src/core/logger";
import { testTransactor } from "./testTransactor";

/** People's agent activity on `orm`, with a silent logger. */
export const agentActivityService = (
  orm: Orm,
  { transact = testTransactor(orm) }: { transact?: Transact } = {},
) =>
  createAgentActivityService({
    orm,
    transact,
    logger: createLogger("silent"),
  });
