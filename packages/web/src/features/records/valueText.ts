import {
  calendarDayOf,
  formatCalendarDate,
  formatMoney,
  utcDay,
} from "@getbroccoli/web-sdk/format";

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

/** A stored number with grouping, in `currency` when it has one; text that is no number as it is. */
export function numberText(value: string, currency?: string | null): string {
  const number = Number(value);
  if (value.trim() === "" || !Number.isFinite(number)) return value;
  return currency ? formatMoney(number, currency) : FULL_NUMBER.format(number);
}

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Up to 15 digits, all a JavaScript number holds exactly, so a small change shows in history without
 * the noise of a computed number. A longer whole number keeps all of its own.
 */
const FULL_NUMBER = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 0,
  maximumSignificantDigits: 15,
  roundingPriority: "morePrecision",
});
