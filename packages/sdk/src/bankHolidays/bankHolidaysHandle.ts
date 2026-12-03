import type { CalendarDate } from "../dates";
import type { SecurityContext } from "../security";
import type { BankHolidayCalendar } from "./bankHolidayCalendar";

/** One bank holiday of a calendar. */
export interface BankHolidayDay {
  date: CalendarDate;
  name: string;
}

/** Each nation's bank holidays, for the modules that cost leave. Dates are public facts. */
export interface BankHolidays {
  /**
   * Each calendar's bank holidays from `from` to `until` inclusive, oldest first. Any signed-in
   * caller or Broccoli itself may read them.
   */
  read(
    ctx: SecurityContext,
    input: { calendars: readonly BankHolidayCalendar[]; from: string; until: string },
  ): Promise<Map<BankHolidayCalendar, BankHolidayDay[]>>;
}
