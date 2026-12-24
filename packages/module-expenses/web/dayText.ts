import { dayMonthYear, weekdayDay } from "@getbroccoli/web-sdk/format";
import { companyToday } from "@getbroccoli/web-sdk/terms";

/** "Wed 16 Dec", or "16 Dec 2025" for a day of another year. */
export function dayText(day: string): string {
  return day.slice(0, 4) === companyToday().slice(0, 4) ? weekdayDay(day) : dayMonthYear(day);
}
