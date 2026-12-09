import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { eq, type Orm } from "@getbroccoli/sdk/db";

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
