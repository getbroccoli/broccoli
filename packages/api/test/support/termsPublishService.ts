import type { Orm, Transact } from "@broccoli/sdk/db";

import { createLogger } from "../../src/core/logger";
import { createTermsPublishService } from "../../src/modules/employees";
import { employeesHandle } from "./employeesHandle";
import { recordsHandle } from "./recordsHandle";
import { calendarDate } from "./calendarDate";
import { testTransactor } from "./testTransactor";
import { createTermsPartAdapter } from "../../src/modules/timeOff";
import { timeOffService } from "./timeOffService";

/** Publishes the working week and time off rules on the supplied date. */
export function termsPublishService(
  orm: Orm,
  {
    today = "2026-06-01",
    transact = testTransactor(orm),
  }: { today?: string; transact?: Transact } = {},
) {
  return createTermsPublishService({
    orm,
    transact,
    logger: createLogger("silent"),
    termsParts: [
      createTermsPartAdapter({
        employees: employeesHandle(orm),
        records: recordsHandle(orm),
        timeOff: timeOffService(orm, { today }),
        today: () => calendarDate(today),
      }),
    ],
    today: () => calendarDate(today),
  });
}
