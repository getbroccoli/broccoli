import type { BankHolidays } from "@getbroccoli/sdk/bankHolidays";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import type { DatedWorkingWeek } from "../domain";

/** The holidays of the calendars these working weeks follow, by calendar. */
export function readBankHolidaysOf(
  bankHolidays: BankHolidays,
  weeks: ReadonlyMap<string, readonly DatedWorkingWeek[]>,
  { from, until }: { from: CalendarDate; until: CalendarDate },
): ReturnType<BankHolidays["read"]> {
  const calendars = [...weeks.values()].flat().map((week) => week.bankHolidayCalendar);
  return bankHolidays.read(PrincipalSecurityContext.system(), {
    calendars: [...new Set(calendars)].filter((calendar) => calendar !== null),
    from,
    until,
  });
}
