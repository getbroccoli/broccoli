import type { CalendarDate } from "../dates";
import type { SecurityContext } from "../security";
import type { BankHolidayCalendar } from "./bankHolidayCalendar";

/** One public holiday of a calendar. */
export interface BankHolidayDay {
  date: CalendarDate;
  name: string;
}

/** Public holidays by calendar, for the modules that cost leave. Dates are public facts. */
export interface BankHolidays {
  /**
   * Each calendar's holidays from `from` to `until` inclusive, oldest first, under the name it was
   * asked by; refuses an unknown calendar. Any signed-in caller or Broccoli itself may read them.
   */
  read(
    ctx: SecurityContext,
    input: { calendars: readonly BankHolidayCalendar[]; from: string; until: string },
  ): Promise<Map<BankHolidayCalendar, BankHolidayDay[]>>;
}
