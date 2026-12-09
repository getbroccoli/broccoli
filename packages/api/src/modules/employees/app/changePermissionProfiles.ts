import { invalidInput } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import { type Employee, employeeNotFound } from "@getbroccoli/sdk/employees";
import type { HistoryLine } from "@getbroccoli/sdk/records";
import {
  type PermissionProfile,
  type ProfileDefinitions,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import { createOwnerService } from "../../../core/instance";
import { createRecordHistoryService } from "../../../core/records";
import { type ChangedProfiles, permissionProfileRepository } from "../../../core/security";
import { employeeRepository, inviteRepository } from "../db";
import { type Invite, inviteReaches, permissionProfilesText } from "../domain";

const owners = createOwnerService();
const recordHistory = createRecordHistoryService();

/** Why a person was left out of a bulk profile change. */
export interface ProfileSkip {
  employeeId: string;
  reason: "IS_OWNER" | "NOT_INVITED_YET";
}

/** What a bulk permission profile change did, as its caller may see it. */
export interface ChangedPermissionProfiles {
  employees: Employee[];
  historyLines: HistoryLine[];
  skipped: ProfileSkip[];
}

/**
 * Applies the delta to everyone it can, joining `tx` after the people are locked: joined people
 * through storage and invited people through their open invite, in one history append.
 */
export async function changePermissionProfiles(
  tx: Tx,
  ctx: SecurityContext,
  {
    employeeIds,
    give,
    remove,
    merged,
    inactive,
  }: {
    employeeIds: string[];
    give: PermissionProfile[];
    remove: PermissionProfile[];
    merged: ProfileDefinitions;
    inactive: ReadonlySet<PermissionProfile>;
  },
): Promise<ChangedPermissionProfiles> {
  const targets = await readTargets(tx, employeeIds);
  const { joined, invited, openOf, owner, notInvited } = targets;
  const delta = await permissionProfileRepository(tx).changeProfiles(
    joined.map(({ userId }) => userId),
    give,
    remove,
    inactive,
  );
  // A custom profile deleted since the definitions were read gives nothing, and so does a
  // deactivated one a person does not hold, on storage or on an open invite.
  if (
    delta.missing.length > 0 ||
    delta.unassignable.length > 0 ||
    !invitesHoldGiven(invited, openOf, give, inactive)
  ) {
    throw invalidInput([{ field: "profiles", code: "not_assignable" }]);
  }
  const inviteChanges = await updateInvites(tx, invited, openOf, give, remove, merged);
  const historyLines = await appendProfileLines(ctx, tx, [
    ...changesOfJoined(joined, delta, merged),
    ...inviteChanges,
  ]);
  return {
    employees: [...joined.map(({ employee }) => employee), ...invited],
    historyLines,
    skipped: [
      ...owner.map(({ id }) => ({ employeeId: id, reason: "IS_OWNER" as const })),
      ...notInvited.map(({ id }) => ({ employeeId: id, reason: "NOT_INVITED_YET" as const })),
    ],
  };
}

/** A joined person with the user whose stored profiles change. */
interface JoinedPerson {
  employee: Employee;
  userId: string;
}

/** Who the delta reaches, whom it skips, and the open invites of the people who have not joined. */
interface BulkTargets {
  joined: JoinedPerson[];
  invited: Employee[];
  owner: Employee[];
  notInvited: Employee[];
  openOf: Map<string, Invite>;
}

/** Locks the people in id order and tells whom the delta reaches: joined, invited, owner, others. */
async function readTargets(tx: Tx, employeeIds: string[]): Promise<BulkTargets> {
  await employeeRepository(tx).lockByIds(employeeIds);
  const found = await employeeRepository(tx).findByIds(employeeIds);
  if (found.length !== employeeIds.length) {
    throw employeeNotFound();
  }
  const ownerUserId = (await owners.readOwner(tx))?.userId;
  const owner = found.filter(({ userId }) => userId !== null && userId === ownerUserId);
  const joined = found.flatMap((employee) =>
    employee.userId !== null && employee.userId !== ownerUserId
      ? [{ employee, userId: employee.userId }]
      : [],
  );
  const unjoined = found.filter(({ userId }) => userId === null);
  const open = await inviteRepository(tx).findOpen(unjoined.map(({ id }) => id));
  const openOf = new Map(open.map((invite) => [invite.employeeId, invite]));
  return {
    joined,
    owner,
    openOf,
    invited: unjoined.filter(({ id, email }) => inviteReaches(openOf.get(id), email)),
    notInvited: unjoined.filter(({ id, email }) => !inviteReaches(openOf.get(id), email)),
  };
}

/** The people whose stored profiles the delta changed, with their display values. */
function changesOfJoined(
  joined: readonly JoinedPerson[],
  delta: ChangedProfiles,
  merged: ProfileDefinitions,
): ProfileLineChange[] {
  const employeeOf = new Map(joined.map(({ employee, userId }) => [userId, employee]));
  return delta.changes.flatMap(({ userId, before, after }) => {
    const line = profileLine(employeeOf.get(userId)!.id, before, after, merged);
    return line ? [line] : [];
  });
}

/** Applies the delta to each invite and writes the ones it changed; returns their history lines. */
async function updateInvites(
  tx: Tx,
  invited: readonly Employee[],
  openOf: ReadonlyMap<string, Invite>,
  give: readonly PermissionProfile[],
  remove: readonly PermissionProfile[],
  merged: ProfileDefinitions,
): Promise<ProfileLineChange[]> {
  const lines: ProfileLineChange[] = [];
  for (const employee of invited) {
    const invite = openOf.get(employee.id)!;
    const after = applyProfileDelta(invite.profiles, give, remove);
    if (!sameProfiles(invite.profiles, after)) {
      await inviteRepository(tx).updateOpenProfiles(employee.id, after);
    }
    const line = profileLine(employee.id, invite.profiles, after, merged);
    if (line) lines.push(line);
  }
  return lines;
}

/** Whether every invited person's open invite already carries the deactivated profiles given. */
function invitesHoldGiven(
  invited: readonly Employee[],
  openOf: ReadonlyMap<string, Invite>,
  give: readonly PermissionProfile[],
  inactive: ReadonlySet<PermissionProfile>,
): boolean {
  const deactivated = give.filter((profile) => inactive.has(profile));
  return deactivated.every((profile) =>
    invited.every(({ id }) => (openOf.get(id)?.profiles ?? []).includes(profile)),
  );
}

/** One person's `permissionProfiles` change, ready for the history append. */
interface ProfileLineChange {
  recordId: string;
  oldValue: string;
  newValue: string;
}

/** The display values of one person's set before and after, or null when they match. */
function profileLine(
  recordId: string,
  before: readonly PermissionProfile[],
  after: readonly PermissionProfile[],
  merged: ProfileDefinitions,
): ProfileLineChange | null {
  const oldValue = permissionProfilesText(before, merged);
  const newValue = permissionProfilesText(after, merged);
  return oldValue === newValue ? null : { recordId, oldValue, newValue };
}

/** Whether two stored profile sets hold the same keys, whatever their order. */
function sameProfiles(
  left: readonly PermissionProfile[],
  right: readonly PermissionProfile[],
): boolean {
  const leftSet = new Set(left);
  return leftSet.size === new Set(right).size && right.every((profile) => leftSet.has(profile));
}

/** The stored profiles with `give` added and `remove` taken away, keeping every other one. */
function applyProfileDelta(
  stored: readonly PermissionProfile[],
  give: readonly PermissionProfile[],
  remove: readonly PermissionProfile[],
): PermissionProfile[] {
  return [...new Set([...stored, ...give])].filter((profile) => !remove.includes(profile));
}

/** One history line for each changed person, in one append. */
async function appendProfileLines(
  ctx: SecurityContext,
  tx: Tx,
  changes: readonly ProfileLineChange[],
): Promise<HistoryLine[]> {
  if (changes.length === 0) {
    return [];
  }
  return recordHistory.append(ctx, tx, {
    recordType: "employee",
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: changes.map(({ recordId, oldValue, newValue }) => ({
      recordId,
      changes: [{ field: "permissionProfiles", oldValue, newValue }],
    })),
  });
}
