import type { Orm } from "@getbroccoli/sdk/db";
import type { TermsPartPort } from "@getbroccoli/sdk/employees";

import { createLogger } from "../../src/core/logger";
import { createTermsService } from "../../src/modules/employees";
import { calendarDate } from "./calendarDate";
import { testTransactor } from "./testTransactor";

/** Employment terms as they stand on the supplied date, with the parts optional modules add. */
export function termsService(
  orm: Orm,
  {
    today = "2026-06-01",
    termsParts = [],
  }: { today?: string; termsParts?: readonly TermsPartPort[] } = {},
) {
  return createTermsService({
    orm,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    termsParts,
    today: () => calendarDate(today),
  });
}
