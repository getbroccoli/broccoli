import { t } from "../copy";

/** Whose holidays a week has: "Scotland bank holidays", or "Germany – Berlin public holidays" outside the UK. */
export function holidaysOf(calendar: string, name: string): string {
  return t(isUkCalendar(calendar) ? "holidays.bankHolidaysOf" : "holidays.publicHolidaysOf", {
    calendar: name,
  });
}

/** Whether a calendar is one of the UK's, whose public holidays are called bank holidays. */
export function isUkCalendar(calendar: string): boolean {
  return calendar.startsWith("GB-");
}
