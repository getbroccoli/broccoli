import type { Orm, Transact } from "@getbroccoli/sdk/db";
import {
  calendarDate,
  employeesHandle,
  recordCloneService as cloneWithParts,
  recordsHandle,
  termsPublishService as publishWithParts,
  termsService as termsWithParts,
} from "@getbroccoli/api/testing";

import { createTermsPartAdapter } from "../../src";
import { timeOffService } from "./timeOffService";

/** Employment terms as they stand on the supplied date; cloning copies time off rules on it too. */
export function termsService(orm: Orm, { today = "2026-06-01" }: { today?: string } = {}) {
  return termsWithParts(orm, { today, termsParts: [timeOffTermsPart(orm, today)] });
}

/** Publishes the working week and time off rules on the supplied date. */
export function termsPublishService(
  orm: Orm,
  { today = "2026-06-01", transact }: { today?: string; transact?: Transact } = {},
) {
  return publishWithParts(orm, { today, transact, termsParts: [timeOffTermsPart(orm, today)] });
}

/** Cloning terms copies their time off rules on the supplied date. */
export function recordCloneService(orm: Orm, { today }: { today: string }) {
  return cloneWithParts(orm, { today, termsParts: [timeOffTermsPart(orm, today)] });
}

function timeOffTermsPart(orm: Orm, today: string) {
  return createTermsPartAdapter({
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
    timeOff: timeOffService(orm, { today }),
    today: () => calendarDate(today),
  });
}
