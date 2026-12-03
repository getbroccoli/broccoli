import type { Orm } from "@broccoli/sdk/db";

import { createLogger } from "../../src/core/logger";
import { createMcpAgentToolService } from "../../src/modules/mcpAgents";
import { createMcpLeaveToolService } from "../../src/modules/timeOff";
import { employeesHandle } from "./employeesHandle";
import { recordsHandle } from "./recordsHandle";
import { bankHolidayService } from "./bankHolidayService";
import { calendarDate } from "./calendarDate";
import { approvalService } from "./processService";
import { taskService } from "./taskService";
import { testTransactor } from "./testTransactor";
import { timeOffService } from "./timeOffService";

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
  });
}

/** The MCP leave tools on the test date, with real time off and approvals. */
export function mcpLeaveToolService(
  orm: Orm,
  {
    today = () => calendarDate("2026-11-26"),
    transact = testTransactor(orm),
    timeOff = timeOffService(orm, { today: today() }),
    approvals = approvalService(orm, { transact }),
  } = {},
) {
  return createMcpLeaveToolService({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
    transact,
    logger: createLogger("silent"),
    today,
    timeOff,
    bankHolidays: bankHolidayService(),
    approvals,
  });
}
