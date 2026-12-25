import { type CalendarDate, parseCalendarDate } from "@getbroccoli/sdk/dates";

/** A real calendar day Postgres can hold: it has no year 0. */
export function parseDay(value: string): CalendarDate | undefined {
  const day = parseCalendarDate(value);
  return day && !day.startsWith("0000") ? day : undefined;
}
