import type { CalendarDate } from "@broccoli/sdk/dates";
import { eq, type Orm } from "@broccoli/sdk/db";

import { employments } from "../../src/modules/employees/db";

/** Ends the person's employment on `endDate`. */
export async function seedEmploymentEnd(
  orm: Orm,
  employeeId: string,
  endDate: string,
): Promise<void> {
  await orm
    .update(employments)
    .set({ endDate: endDate as CalendarDate })
    .where(eq(employments.employeeId, employeeId));
}
