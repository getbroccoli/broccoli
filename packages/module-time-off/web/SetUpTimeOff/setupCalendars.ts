import type { TurnOnTimeOffInput } from "../__generated__/schema";
import { DEFAULT_CALENDAR } from "./timeOffOptions";

/**
 * The calendar for people without a location: the owner's pick while the page asks for one, which it
 * doesn't once every person has a location, else the one most people use.
 */
export function defaultCalendarOf(
  picked: string | undefined,
  locations: readonly { calendar: string; peopleCount: number }[],
  peopleWithoutLocation: number,
): string {
  const isAsked = locations.length === 0 || peopleWithoutLocation > 0;
  return (isAsked && picked) || mostUsedCalendar(locations);
}

/**
 * The calendar most people use, which people without a location start on; England and Wales where
 * no other has more.
 */
export function mostUsedCalendar(
  locations: readonly { calendar: string; peopleCount: number }[],
): string {
  const people = new Map([[DEFAULT_CALENDAR, 0]]);
  for (const { calendar, peopleCount } of locations) {
    people.set(calendar, (people.get(calendar) ?? 0) + peopleCount);
  }
  return [...people].toSorted(([, a], [, b]) => b - a)[0]![0];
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
