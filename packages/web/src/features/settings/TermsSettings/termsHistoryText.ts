import {
  datedChange,
  DAY_FIELDS,
  DAY_NAMES,
  hoursOf,
  shortDate,
  type WeekMinutes,
  weekSummary,
} from "@getbroccoli/web-sdk/terms";

import type { BankHolidayCalendar } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { calendarName } from "@/features/termsDisplay";

import { termsSettingsParts } from "./termsSettingsParts";

/**
 * A change to the terms' working week or a type's rules as the words after its author, naming only
 * what changed, and its date unless it applies from the day it was made: "changed Thu to 8 hours", "changed
 * Annual leave to 22 days a year from 1 Jan 2027"; null for other fields.
 */
export function termsChangeSentence(
  {
    field,
    oldValue,
    newValue,
    newLabel,
  }: {
    field: string;
    oldValue: string | null;
    newValue: string | null;
    newLabel?: string | null;
  },
  madeOn: string,
): string | null {
  if (field === "workingWeek") {
    const week = parseValue<WeekValue>(newValue);
    const before = parseValue<WeekValue>(oldValue);
    if (!week) {
      return before && t("terms.history.weekCancelled", { date: dateOf(before) });
    }
    return datedChange(weekChange(week, before), week.startDate, madeOn);
  }
  return (
    termsSettingsParts
      .allParts()
      .map(({ historyChangedAs }) =>
        historyChangedAs?.({ field, oldValue, newValue, newLabel, madeOn }),
      )
      .find(Boolean) ?? null
  );
}

/** "changed Thu and Fri to 8 hours", "changed bank holidays to Scotland", or the whole new week. */
function weekChange(week: WeekValue, before: WeekValue | null): string {
  const calendarChanged = before?.bankHolidayCalendar !== week.bankHolidayCalendar;
  const days = before
    ? week.minutes.flatMap((minutes, day) => (minutes === before.minutes[day] ? [] : [day]))
    : [];
  if (before && days.length === 0 && calendarChanged) {
    return t("terms.history.bankHolidaysChanged", { calendar: calendarOf(week) });
  }
  const sameHours = new Set(days.map((day) => week.minutes[day])).size === 1;
  if (!calendarChanged && sameHours) {
    const minutes = week.minutes[days[0]!]!;
    const names = dayList(days);
    if (minutes > 0) return t("terms.history.daysHours", { days: names, hours: hoursOf(minutes) });
    return t(days.length === 1 ? "terms.history.dayOff" : "terms.history.daysOff", { days: names });
  }
  const summary = weekSummary(weekMinutesOf(week));
  return t("terms.history.weekChanged", {
    week: calendarChanged
      ? `${summary}, ${t("terms.bankHolidays", { calendar: calendarOf(week) })}`
      : summary,
  });
}

/** "Thu", "Thu and Fri", "Mon, Thu and Fri". */
function dayList(days: number[]): string {
  const names = days.map((day) => t(DAY_NAMES[day]!));
  return names.length === 1
    ? names[0]!
    : t("terms.history.dayList", { days: names.slice(0, -1).join(", "), last: names.at(-1)! });
}

/** A working week as the history keeps it. */
interface WeekValue {
  startDate: string | null;
  minutes: number[];
  bankHolidayCalendar: string;
}

function parseValue<V>(value: string | null): V | null {
  return value === null ? null : (JSON.parse(value) as V);
}

function weekMinutesOf({ minutes }: WeekValue): WeekMinutes {
  return Object.fromEntries(
    DAY_FIELDS.map((field, index) => [field, minutes[index] ?? 0]),
  ) as WeekMinutes;
}

function calendarOf({ bankHolidayCalendar }: WeekValue): string {
  return calendarName(bankHolidayCalendar.toUpperCase() as BankHolidayCalendar);
}

function dateOf({ startDate }: { startDate: string | null }): string {
  return startDate ? shortDate(startDate) : "";
}
