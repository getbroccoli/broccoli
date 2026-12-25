import { calendarDayOf, formatCalendarDate, utcDay } from "@getbroccoli/web-sdk/format";

/**
 * A stored day as "11 Dec 2026". History also holds the text a date field held before its kind
 * changed, such as "TBD", which shows as it is.
 */
export function dateText(value: string): string {
  return isCalendarDay(value) ? formatCalendarDate(value)! : value;
}

/** Whether `value` is a `YYYY-MM-DD` day that exists, so not "2026-02-30". */
export function isCalendarDay(value: string): boolean {
  return CALENDAR_DATE.test(value) && calendarDayOf(utcDay(value), "UTC") === value;
}

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;
