import { addDays, type CalendarDate } from "@getbroccoli/sdk/dates";

import { addDayOffset, type IsWorkingDay } from "./dayOffset";
import type { RecordDateTrigger } from "./processDefinition";

/**
 * The date a record's date triggers a run on, if that is from the later of the day the process was
 * turned on and `maxDaysLate` days ago, to today; null otherwise. Business days are the person's
 * own, or calendar days without `isWorkingDay`.
 */
export function dueTriggerDate(
  trigger: RecordDateTrigger,
  recordDate: CalendarDate,
  { today, turnedOnDay }: { today: CalendarDate; turnedOnDay: CalendarDate },
  isWorkingDay: IsWorkingDay | null = null,
): CalendarDate | null {
  const lateBy = addDays(today, -trigger.maxDaysLate);
  const earliest = turnedOnDay > lateBy ? turnedOnDay : lateBy;
  const triggerDate = addDayOffset(recordDate, trigger.offset, isWorkingDay);
  return triggerDate >= earliest && triggerDate <= today ? triggerDate : null;
}
