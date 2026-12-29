import { addDays, type CalendarDate } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { RecordProcessCapabilities } from "@getbroccoli/sdk/records";

import { type NewRunRow, processRepository, runItemRepository, type StoredProcess } from "../db";
import {
  approvalTriggerItems,
  type DayOffset,
  dueTriggerDate,
  isEveryStepDone,
  type IsWorkingDay,
  type ProcessDefinition,
  type ProcessRunFields,
  type RecordDateTrigger,
  type RunStep,
  type StartCause,
  type TriggerEvent,
} from "../domain";
import type { PeoplePort, RunSubject, WorkingCalendarsPort } from "../ports";
import type { RunEndings } from "./runEndings";
import type { StepStarter } from "./stepStarter";

/** What processes may do with each record type that registered its process capabilities. */
export type ProcessRecordTypes = Readonly<Record<string, RecordProcessCapabilities>>;

/** A stored version's definition, parsed against what the modules registered. */
export type DefinitionReader = (version: {
  schemaVersion: number;
  definition: unknown;
}) => ProcessDefinition;

/** What starting one run needs; the caller holds the process's lock and has checked it may start. */
export interface RunStart {
  process: StoredProcess;
  definition: ProcessDefinition;
  /** The record the run is about. */
  record: { recordType: string; recordId: string };
  /** The person the run is about: the employee, or a task's subject; null for nobody. */
  subject: RunSubject | null;
  startCause: StartCause;
  startedByEmployeeId: string | null;
  triggerDate: CalendarDate | null;
  triggerEvent: TriggerEvent | null;
  startKey: string | null;
  startDay: CalendarDate;
}

/** Starts runs: whom they are about, when they are due, and storing them with their first steps. */
export interface RunStarter {
  /**
   * The subject of each record among these that still exists, by record id: the person it is
   * about, null for nobody. A record that is gone is left out.
   */
  readRecordSubjects(
    tx: Tx,
    recordType: string,
    recordIds: readonly string[],
  ): Promise<Map<string, RunSubject | null>>;
  /**
   * Trusted: creates the runs, a progress row for every step and the tasks of the steps that wait
   * for nothing, in `tx`, as Broccoli, with each run as its tasks' cause, in a fixed number of
   * statements; a run with nothing left to do is finished at once. Returns the runs in the order
   * of `starts`.
   */
  startMany(tx: Tx, starts: readonly RunStart[]): Promise<ProcessRunFields[]>;
  /** The records, of `recordIds` if given, whose date triggers a run today, with that date. */
  findDue(
    tx: Tx,
    trigger: RecordDateTrigger,
    days: { today: CalendarDate; turnedOnDay: CalendarDate },
    recordIds?: readonly string[],
  ): Promise<{ recordId: string; triggerDate: CalendarDate }[]>;
}

export function createRunStarter({
  people,
  workingCalendars,
  recordTypes,
  steps,
  runEndings,
}: {
  people: PeoplePort;
  workingCalendars: WorkingCalendarsPort;
  recordTypes: ProcessRecordTypes;
  steps: StepStarter;
  runEndings: RunEndings;
}): RunStarter {
  const readPeople = (tx: Tx, ids: readonly string[]) =>
    ids.length === 0 ? Promise.resolve(new Map<string, RunSubject>()) : people.readPeople(tx, ids);

  /** The working days of whom each record is about, for an offset in business days. */
  async function readWorkingDaysOf(
    tx: Tx,
    { recordType, offset }: RecordDateTrigger,
    dates: ReadonlyMap<string, CalendarDate>,
  ): Promise<(recordId: string) => IsWorkingDay | null> {
    if (offset.unit === "calendar_days" || dates.size === 0) return () => null;
    const subjectIds = await recordTypes[recordType]!.readSubjects(tx, [...dates.keys()]);
    const workingDays = await workingCalendars.readWorkingDays(tx, {
      employeeIds: [...new Set([...subjectIds.values()].flatMap((id) => (id ? [id] : [])))],
      days: [...dates.values()],
    });
    return (recordId) => workingDays.get(subjectIds.get(recordId) ?? "") ?? null;
  }

  return {
    async readRecordSubjects(tx, recordType, recordIds) {
      if (!Object.hasOwn(recordTypes, recordType)) {
        throw new Error(`Record type ${recordType} cannot be the subject of a process.`);
      }
      const subjectIds = await recordTypes[recordType]!.readSubjects(tx, [...new Set(recordIds)]);
      const found = await readPeople(
        tx,
        [...subjectIds.values()].flatMap((id) => (id ? [id] : [])),
      );
      return new Map(
        [...subjectIds].map(([recordId, subjectId]) => [
          recordId,
          subjectId ? (found.get(subjectId) ?? null) : null,
        ]),
      );
    },

    async startMany(tx, starts) {
      if (starts.length === 0) return [];
      const firstSteps = await steps.planFirstSteps(
        tx,
        starts.map((start) => ({
          definition: start.definition,
          processKey: start.process.key,
          builtIn: start.process.builtIn,
          record: start.record,
          subject: start.subject,
          triggerEvent: start.triggerEvent,
          startDay: start.startDay,
        })),
      );
      const now = new Date();
      const runs = await processRepository(tx).insertRuns(
        starts.map((start, index) => newRun(start, firstSteps[index]!.progress, now)),
      );
      const items = starts.flatMap((start, index) =>
        approvalTriggerItems(start.triggerEvent).map((item, itemIndex) => ({
          runId: runs[index]!.id,
          position: itemIndex + 1,
          ...item,
        })),
      );
      await runItemRepository(tx).insertItems(items);
      await steps.saveFirstSteps(
        tx,
        runs.map((run, index) => ({
          ...starts[index]!,
          run,
          processKey: starts[index]!.process.key,
          builtIn: starts[index]!.process.builtIn,
          first: firstSteps[index]!,
        })),
      );
      // A run with nothing to do, such as one whose only step had nobody to give it to, ends at once.
      await runEndings.publishEnded(
        tx,
        runs.map((run, index) => ({ ...run, steps: firstSteps[index]!.progress })),
      );
      return runs;
    },

    async findDue(tx, trigger, days, recordIds) {
      // A record's trigger date is at most the offset's span away from its date.
      const span = spanOf(trigger.offset) + trigger.maxDaysLate;
      const dates = await recordTypes[trigger.recordType]!.findByDateBetween!(tx, {
        field: trigger.dateField,
        from: addDays(days.today, -span),
        until: addDays(days.today, span),
        recordIds,
      });
      const workingDayOf = await readWorkingDaysOf(tx, trigger, dates);
      return [...dates].flatMap(([recordId, date]) => {
        const triggerDate = dueTriggerDate(trigger, date, days, workingDayOf(recordId));
        return triggerDate ? [{ recordId, triggerDate }] : [];
      });
    },
  };
}

function newRun(start: RunStart, progress: readonly RunStep[], now: Date) {
  const finished = isEveryStepDone(progress);
  return {
    processId: start.process.id,
    processVersionId: start.process.activeVersion.id,
    recordType: start.record.recordType,
    recordId: start.record.recordId,
    subjectEmployeeId: start.subject?.id ?? null,
    startCause: start.startCause,
    startedByEmployeeId: start.startedByEmployeeId,
    triggerDate: start.triggerDate,
    triggerEvent: start.triggerEvent,
    startKey: start.startKey,
    startDay: start.startDay,
    status: finished ? "finished" : "in_progress",
    finishedAt: finished ? now : null,
    cancelledAt: null,
    cancelledByEmployeeId: null,
    cancelCause: null,
    cancelReason: null,
  } satisfies NewRunRow;
}

/** How far a trigger date can be from its record's date: business days stretch by weekends and holidays. */
function spanOf({ amount, unit }: DayOffset): number {
  return unit === "calendar_days" ? Math.abs(amount) : Math.abs(amount) * 2 + 14;
}
