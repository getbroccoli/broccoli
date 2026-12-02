import { type MessageKey, t } from "@/i18n";
import { addDays, calendarDayOf, utcDay } from "@/lib/calendarDay";

/** A working week's minutes per day, Monday first. */
export type WeekMinutes = Record<(typeof DAY_FIELDS)[number], number>;

/** "Mon–Fri, 7.5 hours"; days that are not a run are listed; unequal hours read as a weekly total. */
export function weekSummary(week: WeekMinutes): string {
  const worked = DAY_FIELDS.flatMap((field, index) => (week[field] > 0 ? [index] : []));
  if (worked.length === 0) return t("terms.week.none");
  const minutes = worked.map((index) => week[DAY_FIELDS[index]!]);
  const hours = minutes.every((value) => value === minutes[0])
    ? t("terms.week.hours", { hours: hoursOf(minutes[0]!) })
    : t("terms.week.hoursAWeek", { hours: hoursOf(minutes.reduce((sum, value) => sum + value)) });
  return `${daysText(worked)}, ${hours}`;
}

/** A working week as its planned line: "From 1 Dec 2026: Mon–Thu, 8 hours". */
export function plannedWeekLine(version: WeekMinutes & { startDate?: string | null }): string {
  return t("terms.planned", {
    date: shortDate(version.startDate ?? ""),
    rule: weekSummary(version),
  });
}

/**
 * Versions from today on, as the API sends them, split into the one covering `today`, if any, and
 * the planned ones; one that ended since they were read, such as a page left open overnight, goes.
 */
export function splitVersions<V extends { startDate?: string | null; endDate?: string | null }>(
  allVersions: readonly V[],
  today: string,
): { current: V | null; planned: V[] } {
  const versions = allVersions.filter(({ endDate }) => endDate == null || endDate >= today);
  const first = versions[0];
  const firstIsCurrent = first !== undefined && (first.startDate ?? "") <= today;
  return {
    current: firstIsCurrent ? first : null,
    planned: versions.slice(firstIsCurrent ? 1 : 0),
  };
}

/**
 * The version a cancel of the one from `startDate` extends: the one before it in date order, as a
 * terms' versions follow each other without gaps; null for the first.
 */
export function versionBefore<V extends { startDate?: string | null }>(
  versions: readonly V[],
  startDate: string,
): V | null {
  const index = versions.findIndex((version) => version.startDate === startDate);
  return index > 0 ? versions[index - 1]! : null;
}

/** The version covering `date`; null when none does. */
export function versionOn<V extends { startDate?: string | null; endDate?: string | null }>(
  versions: readonly V[],
  date: string,
): V | null {
  return (
    versions.find(
      ({ startDate, endDate }) => (startDate ?? "") <= date && (endDate == null || endDate >= date),
    ) ?? null
  );
}

/** The company's today, in London, as the API decides which versions are from today on. */
export function companyToday(): string {
  return calendarDayOf(new Date(), "Europe/London");
}

/** Minutes as hours without a trailing ".0": 450 as "7.5", 480 as "8". */
export function hoursOf(minutes: number): string {
  return String(Math.round((minutes / 60) * 100) / 100);
}

/** The seven day fields, Monday first, as the working week's cells show them. */
export const DAY_FIELDS = [
  "mondayMinutes",
  "tuesdayMinutes",
  "wednesdayMinutes",
  "thursdayMinutes",
  "fridayMinutes",
  "saturdayMinutes",
  "sundayMinutes",
] as const;

/** Each day's short name, Monday first. */
export const DAY_NAMES: MessageKey[] = [
  "terms.day.mon",
  "terms.day.tue",
  "terms.day.wed",
  "terms.day.thu",
  "terms.day.fri",
  "terms.day.sat",
  "terms.day.sun",
];

function daysText(worked: number[]): string {
  const isRun = worked.every((day, index) => index === 0 || day === worked[index - 1]! + 1);
  if (isRun && worked.length > 1) {
    return `${t(DAY_NAMES[worked[0]!]!)}–${t(DAY_NAMES[worked.at(-1)!]!)}`;
  }
  return worked.map((day) => t(DAY_NAMES[day]!)).join(", ");
}

/** A `YYYY-MM-DD` day as "1 Dec 2026". */
export function shortDate(value: string): string {
  return SHORT_DATE.format(utcDay(value));
}

// Formatted in UTC from a UTC timestamp, so no time zone moves the calendar day.
const SHORT_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * The row a cancelled one's days go back to: the one before it, when it ends the day before; null
 * across a gap, which stays empty.
 */
export function rowBefore<V extends { startDate: string; endDate?: string | null }>(
  rows: readonly V[],
  startDate: string,
): V | null {
  const before = versionBefore(rows, startDate);
  return before?.endDate === addDays(startDate, -1) ? before : null;
}

/** The change with " from <date>" when it applies from another day than the one it was made. */
export function datedChange(change: string, startDate: string | null, madeOn: string): string {
  return startDate && startDate !== madeOn
    ? t("terms.history.from", { change, date: shortDate(startDate) })
    : change;
}
