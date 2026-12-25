import { addDays, formatCalendarDate } from "@getbroccoli/web-sdk/format";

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
