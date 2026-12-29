import { addDays, dayMonthYear, formatCalendarDate } from "@getbroccoli/web-sdk/format";

import { t } from "../i18n";

/** A leave year's first and last day. */
export type LeaveYear = { start: string; end: string };

/** "2026" for a calendar year, else the date range. */
export function leaveYearLabel({ start, end }: LeaveYear): string {
  const year = start.slice(0, 4);
  return start === `${year}-01-01` && end === `${year}-12-31`
    ? year
    : `${formatCalendarDate(start)} – ${formatCalendarDate(end)}`;
}

/** The whole year after a leave year; a first one may be shorter. */
export function leaveYearAfter({ end }: LeaveYear): LeaveYear {
  const start = addDays(end, 1);
  return { start, end: addDays(`${Number(start.slice(0, 4)) + 1}${start.slice(4)}`, -1) };
}

/** A type's leave year, and its start when that is still to come. */
type TypePeriod = { startsOn?: string | null; periodStart: string; periodEnd: string };

/** When a type starts, or its leave year where that is not the section's; else undefined. */
export function ownPeriod(type: TypePeriod, section: TypePeriod | undefined): string | undefined {
  if (type.startsOn) {
    return t("timeOff.text.starts", { date: dayMonthYear(type.startsOn) });
  }
  return type.periodStart === section?.periodStart && type.periodEnd === section.periodEnd
    ? undefined
    : leaveYearLabel({ start: type.periodStart, end: type.periodEnd });
}
