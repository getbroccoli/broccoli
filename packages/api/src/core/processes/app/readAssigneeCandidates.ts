import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";

import { approvalNeedsFallback, type AssigneeCandidates, type ProcessRole } from "../domain";
import type { PeoplePort, RunSubject } from "../ports";
import type { ProcessRecordTypes } from "./runStarter";

/** The record a run is about. */
type RunRecord = { recordType: string; recordId: string };

/**
 * For each run, its subject, its subject's manager on `day`, the owner, the earliest other admin
 * when an approval asks for one, and the record's employee fields its assignees name.
 */
export async function readAssigneeCandidates(
  { people, recordTypes }: { people: PeoplePort; recordTypes: ProcessRecordTypes },
  tx: Tx,
  runs: readonly {
    subject: RunSubject | null;
    day: CalendarDate;
    employeeFields: readonly string[];
    record: RunRecord;
    processKey?: string;
    requesterEmployeeId?: string | null;
    roles?: readonly ProcessRole[];
  }[],
): Promise<AssigneeCandidates[]> {
  const owner = await people.readOwner(tx);
  const managersByDay = await readManagersByDay(people, tx, runs);
  const roleHolders = await readRoleHolders(people, tx, runs);
  const candidates: AssigneeCandidates[] = [];
  const needFallback: Fallback[] = [];
  for (const run of runs) {
    const { subject, day, employeeFields, record, processKey, requesterEmployeeId } = run;
    const candidate: AssigneeCandidates = {
      subject: subject?.id ?? null,
      subjects_manager: subject ? (managersByDay.get(day)!.get(subject.id) ?? null) : null,
      workspace_owner: owner,
      other_admin: null,
      requester_can_sign_in: false,
      // shortcut: one read per run naming a record's employee, the others keep their batch; batch it when such bulk starts slow down.
      record_employee: await readRecordEmployees(recordTypes, tx, record, employeeFields),
      process_role: Object.fromEntries(
        (run.roles ?? []).flatMap(({ key, employeeId }) =>
          roleHolders.has(employeeId) ? [[key, employeeId]] : [],
        ),
      ),
    };
    candidates.push(candidate);
    if (
      processKey &&
      requesterEmployeeId &&
      approvalNeedsFallback({ processKey, candidates: candidate, requesterEmployeeId })
    ) {
      needFallback.push({ candidate, requester: requesterEmployeeId, day });
    }
  }
  await addFallbackCandidates(people, tx, owner, needFallback);
  return candidates;
}

/** Each subject's manager on the day its run asks about. */
async function readManagersByDay(
  people: PeoplePort,
  tx: Tx,
  runs: readonly { subject: RunSubject | null; day: CalendarDate }[],
): Promise<Map<CalendarDate, Map<string, string>>> {
  const managersByDay = new Map<CalendarDate, Map<string, string>>();
  for (const day of new Set(runs.map((run) => run.day))) {
    const employeeIds = runs.flatMap((run) =>
      run.day === day && run.subject ? [run.subject.id] : [],
    );
    managersByDay.set(day, await people.readManagersOn(tx, { employeeIds, date: day }));
  }
  return managersByDay;
}

/** The holders of the runs' roles still in Broccoli. */
async function readRoleHolders(
  people: PeoplePort,
  tx: Tx,
  runs: readonly { roles?: readonly ProcessRole[] }[],
): Promise<ReadonlySet<string>> {
  const ids = new Set(runs.flatMap(({ roles = [] }) => roles.map(({ employeeId }) => employeeId)));
  return ids.size === 0 ? ids : new Set((await people.readPeople(tx, [...ids])).keys());
}

/** An approval with no first approver, and the day it asks about. */
type Fallback = { candidate: AssigneeCandidates; requester: string; day: CalendarDate };

/** Another admin and whether the requester can sign in, for approvals with no first approver. */
async function addFallbackCandidates(
  people: PeoplePort,
  tx: Tx,
  owner: string | null,
  needFallback: readonly Fallback[],
): Promise<void> {
  if (needFallback.length === 0) return;
  const canSignIn = await people.readPeopleWhoCanSignIn(
    tx,
    needFallback.map(({ requester }) => requester),
  );
  for (const [day, approvals] of Map.groupBy(needFallback, (approval) => approval.day)) {
    const admins = await people.readOtherAdmins(tx, { excluding: owner, date: day });
    for (const { candidate, requester } of approvals) {
      candidate.other_admin = admins.find((id) => id !== requester) ?? null;
      candidate.requester_can_sign_in = canSignIn.has(requester);
    }
  }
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
