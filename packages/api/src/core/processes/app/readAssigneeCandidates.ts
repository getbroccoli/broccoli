import type { CalendarDate } from "@broccoli/sdk/dates";
import type { Tx } from "@broccoli/sdk/db";

import { type AssigneeCandidates, recordEmployeeFields, type ProcessDefinition } from "../domain";
import type { PeoplePort, RunSubject } from "../ports";
import type { ProcessRecordTypes } from "./runStarter";

/** The record a run is about. */
type RunRecord = { recordType: string; recordId: string };

/**
 * For each run, its subject, its subject's manager on `day` and the owner, and its record's
 * employee fields when its steps name one.
 */
export async function readAssigneeCandidates(
  { people, recordTypes }: { people: PeoplePort; recordTypes: ProcessRecordTypes },
  tx: Tx,
  runs: readonly {
    subject: RunSubject | null;
    day: CalendarDate;
    definition: ProcessDefinition;
    record: RunRecord;
  }[],
): Promise<AssigneeCandidates[]> {
  const owner = await people.readOwner(tx);
  const managersByDay = new Map<CalendarDate, Map<string, string>>();
  for (const day of new Set(runs.map((run) => run.day))) {
    const employeeIds = runs.flatMap((run) =>
      run.day === day && run.subject ? [run.subject.id] : [],
    );
    managersByDay.set(day, await people.readManagersOn(tx, { employeeIds, date: day }));
  }
  const candidates: AssigneeCandidates[] = [];
  for (const { subject, day, definition, record } of runs) {
    candidates.push({
      subject: subject?.id ?? null,
      subjects_manager: subject ? (managersByDay.get(day)!.get(subject.id) ?? null) : null,
      workspace_owner: owner,
      // shortcut: one read per run naming a record's employee, the others keep their batch; batch it when such bulk starts slow down.
      record_employee: await readRecordEmployees(
        recordTypes,
        tx,
        record,
        recordEmployeeFields(definition),
      ),
    });
  }
  return candidates;
}

/** The record's employee fields as they are now; none when it is gone or its type has none. */
async function readRecordEmployees(
  recordTypes: ProcessRecordTypes,
  tx: Tx,
  { recordType, recordId }: RunRecord,
  fields: readonly string[],
): Promise<Record<string, string | null>> {
  if (fields.length === 0) return {};
  return (await recordTypes[recordType]?.readEmployees?.(tx, recordId, fields)) ?? {};
}
