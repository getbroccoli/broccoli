import { invalidInput } from "@broccoli/sdk";
import { type CalendarDate, parseCalendarDate } from "@broccoli/sdk/dates";

/** A `YYYY-MM-DD` date sent in `field`; refuses anything else. */
export function parsePeriodDate(field: string, value: string): CalendarDate {
  const date = parseCalendarDate(value);
  if (!date) {
    throw invalidInput([{ field, code: "invalid" }]);
  }
  return date;
}
