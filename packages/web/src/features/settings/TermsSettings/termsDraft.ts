import { addDays, utcDay } from "@getbroccoli/web-sdk/format";
import {
  holidaysOf,
  shortDate,
  versionOn,
  type WeekMinutes,
  weekSummary,
} from "@getbroccoli/web-sdk/terms";

import { t } from "@/i18n";

/** A box in "What changes": the new value, and from when. */
export type ChangeBox = { title: string; detail: string };

/**
 * The box in "What changes" for the week: the new week, with its public holidays unless `planned`
 * already has them by then, and from when.
 */
export function weekChangeBox(
  week: WeekMinutes & Holidays,
  startDate: string,
  planned: readonly (Holidays & { startDate: string; endDate?: string | null })[],
): ChangeBox {
  const before = versionOn(planned, addDays(startDate, -1));
  const holidays = holidaysOf(week.bankHolidayCalendar, week.bankHolidayCalendarName);
  const summary = weekSummary(week);
  return {
    title: t("terms.edit.week.changeTitle", {
      week:
        before?.bankHolidayCalendar === week.bankHolidayCalendar
          ? summary
          : `${summary}, ${holidays}`,
    }),
    detail: fromDate(startDate),
  };
}

type Holidays = { bankHolidayCalendar: string; bankHolidayCalendarName: string };

/** "the 6 people", "the 1 person", or "people" while the count is loading. */
export function peopleText(people: number | null): string {
  if (people === null) return t("terms.edit.peopleLoading");
  return people === 1
    ? t("terms.edit.onePerson")
    : t("terms.edit.people", { count: String(people) });
}

/** "From 1 Dec 2026." */
function fromDate(startDate: string): string {
  return t("terms.edit.fromDate", { date: shortDate(startDate) });
}

/** A `YYYY-MM-DD` day as "1 December 2026". */
export function longDate(value: string): string {
  return LONG_DATE.format(utcDay(value));
}

const LONG_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
