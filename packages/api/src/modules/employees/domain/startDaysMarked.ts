import { addDays, type CalendarDate, daysBetween } from "@getbroccoli/sdk/dates";

/** A date, and the month and day (`MM-DD`) of the starts it marks. */
export interface StartDayMarked {
  date: CalendarDate;
  monthDay: string;
}

/**
 * The start days each date from `from` to `until`, both included, marks: its own, and on
 * 28 February of a year without a 29th, 29 February's too.
 */
export function startDaysMarked(from: CalendarDate, until: CalendarDate): StartDayMarked[] {
  return Array.from({ length: daysBetween(from, until) + 1 }, (_, index) => {
    const date = addDays(from, index);
    const monthDay = date.slice(5);
    const lastDayOfShortFebruary = monthDay === "02-28" && addDays(date, 1).endsWith("-03-01");
    return lastDayOfShortFebruary
      ? [
          { date, monthDay },
          { date, monthDay: "02-29" },
        ]
      : [{ date, monthDay }];
  }).flat();
}
