import type { Orm } from "@broccoli/sdk/db";

import { createLogger } from "../../src/core/logger";
import { createTermsService } from "../../src/modules/employees";
import { employeesHandle } from "./employeesHandle";
import { calendarDate } from "./calendarDate";
import { testTransactor } from "./testTransactor";
import { createTermsPartAdapter } from "../../src/modules/timeOff";
import { timeOffService } from "./timeOffService";

/** Employment terms as they stand on the supplied date; cloning copies time off rules on it too. */
export function termsService(orm: Orm, { today = "2026-06-01" }: { today?: string } = {}) {
  return createTermsService({
    orm,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    termsParts: [
      createTermsPartAdapter({
        employees: employeesHandle(orm),
        timeOff: timeOffService(orm, { today }),
        today: () => calendarDate(today),
      }),
    ],
    today: () => calendarDate(today),
  });
}
