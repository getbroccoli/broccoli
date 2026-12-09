import type { Orm } from "@getbroccoli/sdk/db";
import {
  approvalService,
  bankHolidayService,
  calendarDate,
  createLogger,
  employeesHandle,
  recordsHandle,
  testTransactor,
} from "@getbroccoli/api/testing";

import { createMcpLeaveToolService } from "../../src";
import { timeOffService } from "./timeOffService";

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
