import type { TurnOnTimeOffInput } from "../__generated__/schema";
import { DEFAULT_CALENDAR } from "./timeOffOptions";

/** The calendar most locations use, which people without a location start on. */
export function mostUsedCalendar(calendars: readonly string[]): string {
  const uses = (calendar: string) => calendars.filter((other) => other === calendar).length;
  return calendars.toSorted((a, b) => uses(b) - uses(a))[0] ?? DEFAULT_CALENDAR;
}

/** What setup's last page sends: terms for each calendar in use, and each location's calendar. */
export function timeOffChoiceOf(
  locations: readonly { name: string; calendar: string }[],
  defaultCalendar: string,
  defaults: Pick<TurnOnTimeOffInput["terms"][number], "workingWeek" | "annualLeavePolicyKey">,
): TurnOnTimeOffInput {
  const inUse = new Set([defaultCalendar, ...locations.map(({ calendar }) => calendar)]);
  return {
    terms: [...inUse].map((calendar) => ({ bankHolidayCalendar: calendar, ...defaults })),
    locationTerms: locations.map(({ name, calendar }) => ({
      locationName: name,
      bankHolidayCalendar: calendar,
    })),
    defaultBankHolidayCalendar: defaultCalendar,
  };
}
