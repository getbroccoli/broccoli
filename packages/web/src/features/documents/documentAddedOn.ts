import { calendarDayOf, formatCalendarDate } from "@getbroccoli/web-sdk/format";

/** The day a document was added, in the viewer's time zone. */
export function documentAddedOn(addedAt: string): string | null {
  return formatCalendarDate(calendarDayOf(new Date(addedAt)));
}
