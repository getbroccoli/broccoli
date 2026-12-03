import type { Orm, Transact } from "@broccoli/sdk/db";
import type { TermsPartPort } from "@broccoli/sdk/employees";

import { createLogger } from "../../src/core/logger";
import { createTermsPublishService } from "../../src/modules/employees";
import { calendarDate } from "./calendarDate";
import { testTransactor } from "./testTransactor";

/** Publishes the working week, and the parts optional modules add, on the supplied date. */
export function termsPublishService(
  orm: Orm,
  {
    today = "2026-06-01",
    transact = testTransactor(orm),
    termsParts = [],
  }: { today?: string; transact?: Transact; termsParts?: readonly TermsPartPort[] } = {},
) {
  return createTermsPublishService({
    orm,
    transact,
    logger: createLogger("silent"),
    termsParts,
    today: () => calendarDate(today),
  });
}
