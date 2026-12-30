import type { Orm } from "@getbroccoli/sdk/db";

import {
  isCustomProfileKey,
  permissionProfilesRepository,
  type ReadInvitedProfiles,
} from "../../../../core/security";
import { inviteRepository } from "../../db";
import { canAccept, type Invite, isExpired, profilesOnJoining } from "../../domain";

/**
 * Reads the profiles people would get by accepting their invite now. It takes the pool, never a
 * transaction, so its wait for an acceptance holds no lock afterwards and then reads what that left.
 */
export function invitedProfilesReader(orm: Orm): ReadInvitedProfiles {
  const invites = inviteRepository(orm);
  return async (employeeIds) => {
    if (employeeIds.length === 0) return new Map();
    // One time for every check, so an invite cannot run out between them without the wait below.
    const now = new Date();
    const open = await readOpenInvites(orm, employeeIds, now);
    if (open.length === 0) return new Map();
    const invitees = await invites.findInvitees(open.map(({ employeeId }) => employeeId));
    const inviteeOf = new Map(invitees.map((invitee) => [invitee.employee.id, invitee]));
    const acceptable = open.filter((invite) => {
      const invitee = inviteeOf.get(invite.employeeId);
      return invitee !== undefined && canAccept(invite, invitee, now);
    });
    const active = await readActiveCustomProfiles(orm, acceptable);
    return new Map(
      acceptable.map((invite) => [invite.employeeId, profilesOnJoining(invite, active)]),
    );
  };
}

/** The open invites of these employees, once no acceptance that began in time is still joining one. */
async function readOpenInvites(
  orm: Orm,
  employeeIds: readonly string[],
  now: Date,
): Promise<Invite[]> {
  const invites = inviteRepository(orm);
  const open = await invites.findOpen(employeeIds);
  const expired = open.filter((invite) => isExpired(invite, now));
  if (expired.length === 0) return open;
  // Before its commit, such an acceptance looks like an expired invite, whose person has Employee alone.
  await invites.waitForAcceptance(expired.map(({ id }) => id));
  return invites.findOpen(employeeIds);
}

/** The custom profiles these invites name that are still stored and active, by key. */
async function readActiveCustomProfiles(
  orm: Orm,
  invites: readonly Invite[],
): Promise<Set<string>> {
  const keys = invites.flatMap(({ profiles }) => profiles.filter(isCustomProfileKey));
  const stored = await permissionProfilesRepository(orm).findByKeys(keys);
  return new Set(stored.filter(({ active }) => active).map(({ key }) => key));
}
