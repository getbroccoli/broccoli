import { type CalendarDate, parseCalendarDate } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";

import {
  type ProcessDefinition,
  recordDateFieldsOf,
  type StepDayAnchors,
  stepDaysOf,
} from "../domain";
import type { RunSubject, WorkingCalendarsPort } from "../ports";
import type { ProcessRecordTypes } from "./runStarter";

/** What reading step days needs of a run. */
export interface StepDaysRun {
  definition: ProcessDefinition;
  subject: RunSubject | null;
  record: { recordType: string; recordId: string };
  startDay: CalendarDate;
  /** The day whose steps start. */
  today: CalendarDate;
}

/** What each run's step days count from: its start day, record dates and subject's working days. */
export async function readStepDayAnchors(
  {
    recordTypes,
    workingCalendars,
  }: { recordTypes: ProcessRecordTypes; workingCalendars: WorkingCalendarsPort },
  tx: Tx,
  runs: readonly StepDaysRun[],
): Promise<StepDayAnchors[]> {
  const recordDates: StepDayAnchors["recordDates"][] = [];
  // shortcut: one read per run and field counting from its record's dates; batch by record type when bulk starts of such processes slow down.
  for (const run of runs) recordDates.push(await readRecordDates(recordTypes, tx, run));
  const workingDays = await workingCalendars.readWorkingDays(tx, {
    employeeIds: subjectsCountingBusinessDays(runs),
    days: runs.flatMap(({ startDay, today }, index) => [
      startDay,
      today,
      ...Object.values(recordDates[index]!).flatMap((date) => (date ? [date] : [])),
    ]),
  });
  return runs.map(({ startDay, today, subject }, index) => ({
    startDay,
    today,
    recordDates: recordDates[index]!,
    isWorkingDay: workingDays.get(subject?.id ?? "") ?? null,
  }));
}

async function readRecordDates(
  recordTypes: ProcessRecordTypes,
  tx: Tx,
  { definition, record: { recordType, recordId } }: StepDaysRun,
): Promise<Record<string, CalendarDate | null>> {
  const dates: Record<string, CalendarDate | null> = {};
  for (const field of recordDateFieldsOf(definition)) {
    const found = await recordTypes[recordType]!.findByDateBetween!(tx, {
      field,
      from: FIRST_DAY,
      until: LAST_DAY,
      recordIds: [recordId],
    });
    dates[field] = found.get(recordId) ?? null;
  }
  return dates;
}

const FIRST_DAY = parseCalendarDate("0001-01-01")!;
const LAST_DAY = parseCalendarDate("9999-12-31")!;

function subjectsCountingBusinessDays(runs: readonly StepDaysRun[]): string[] {
  const ids = runs.flatMap(({ definition, subject }) =>
    subject && stepDaysOf(definition).some(({ unit }) => unit === "business_days")
      ? [subject.id]
      : [],
  );
  return [...new Set(ids)];
}
