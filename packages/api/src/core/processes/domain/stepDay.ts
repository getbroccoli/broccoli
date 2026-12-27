import type { CalendarDate } from "@getbroccoli/sdk/dates";

import { addDayOffset, type IsWorkingDay } from "./dayOffset";
import type { DayOffset, ProcessDefinition, TaskStep } from "./processDefinition";
import { taskStepsOf } from "./processDefinition";

/** A day of a step, counted from the run's start day or from one of the record's date fields. */
export interface StepDay extends DayOffset {
  /** The start day when left out. */
  from?: "process_start" | { recordDate: string };
}

/** The day a step's task is due; unlike a start day, it may count from the day the step starts. */
export interface StepDueDay extends DayOffset {
  from?: StepDay["from"] | "step_start";
}

/** What a run's step days count from. */
export interface StepDayAnchors {
  /** The day whose steps start. */
  today: CalendarDate;
  startDay: CalendarDate;
  /** The record's date fields its steps name, as they are now; null for one with no date. */
  recordDates: Readonly<Record<string, CalendarDate | null>>;
  isWorkingDay: IsWorkingDay | null;
}

/** The date a step's day falls on; null while the record has no such date. */
export function dateOfStepDay(day: StepDueDay, anchors: StepDayAnchors): CalendarDate | null {
  const from =
    typeof day.from === "object"
      ? (anchors.recordDates[day.from.recordDate] ?? null)
      : day.from === "step_start"
        ? anchors.today
        : anchors.startDay;
  return from && addDayOffset(from, day, anchors.isWorkingDay);
}

/** Whether the step may start today: it has no start day, or that day has come. */
export function hasStartDayCome(
  { startOn }: Pick<TaskStep, "startOn">,
  anchors: StepDayAnchors,
): boolean {
  if (!startOn) return true;
  const day = dateOfStepDay(startOn, anchors);
  return day !== null && day <= anchors.today;
}

/** The days the definition's steps count, due days and start days. */
export function stepDaysOf({ steps }: Pick<ProcessDefinition, "steps">): StepDueDay[] {
  return [
    ...taskStepsOf(steps).map(({ task }) => task.due),
    ...steps.flatMap(({ startOn }) => (startOn ? [startOn] : [])),
  ];
}

/** The record's date fields the definition's steps count from. */
export function recordDateFieldsOf(definition: Pick<ProcessDefinition, "steps">): string[] {
  const fields = stepDaysOf(definition).flatMap(({ from }) =>
    typeof from === "object" ? [from.recordDate] : [],
  );
  return [...new Set(fields)];
}
