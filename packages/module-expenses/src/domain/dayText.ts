import { type CalendarDate, formatShortDay } from "@getbroccoli/sdk/dates";

/** "Wed 16 Dec", or "16 Dec 2025" for a day of another year than today's, as the web app writes it. */
export function dayText(day: CalendarDate, today: CalendarDate): string {
  const year = day.slice(0, 4);
  const text = formatShortDay(day);
  return year === today.slice(0, 4) ? text : `${text.slice(text.indexOf(" ") + 1)} ${year}`;
}
