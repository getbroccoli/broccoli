import type { Orm } from "@getbroccoli/sdk/db";

import { createLogger } from "../../src/core/logger";
import { createModuleOptionsService } from "../../src/core/moduleOptions";
import { createMcpAgentToolService } from "../../src/modules/mcpAgents";
import { calendarDate } from "./calendarDate";
import { taskService } from "./taskService";
import { testTransactor } from "./testTransactor";

/** The MCP people and task tools on the test date. */
export function mcpAgentToolService(
  orm: Orm,
  {
    today = () => calendarDate("2026-11-26"),
    transact = testTransactor(orm),
    tasks = taskService(orm, { transact }),
  } = {},
) {
  return createMcpAgentToolService({
    orm,
    transact,
    logger: createLogger("silent"),
    today,
    tasks,
    moduleOptions: createModuleOptionsService({
      orm,
      transact,
      logger: createLogger("silent"),
      declarations: () => new Map(),
    }),
  });
}
