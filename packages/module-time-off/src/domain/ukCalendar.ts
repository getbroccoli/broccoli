import type { BankHolidayCalendar } from "@getbroccoli/sdk/bankHolidays";

/** Whether the calendar is one of the UK's, where time off rules differ from other countries. */
export function isUkCalendar(calendar: BankHolidayCalendar): boolean {
  return calendar.startsWith("GB-");
}
