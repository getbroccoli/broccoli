import { type CalendarDate, weekdayOf } from "@getbroccoli/sdk/dates";
import type { RecordExportProblem } from "@getbroccoli/sdk/records";

const SATURDAY = 5;

/** Refuses a day the money can no longer leave on. */
export function pastDateProblems(date: CalendarDate, today: CalendarDate): RecordExportProblem[] {
  if (date >= today) return [];
  return [{ message: "This date is in the past. Choose today or a later day.", blocks: true }];
}

/** Refuses a day Bacs doesn't process a file on; it also refuses bank holidays, which aren't checked. */
export function processingDayProblems(
  date: CalendarDate,
  today: CalendarDate,
): RecordExportProblem[] {
  if (date > today && weekdayOf(date) < SATURDAY) return [];
  return [
    { message: "Bacs needs a processing day after today, from Monday to Friday.", blocks: true },
  ];
}
