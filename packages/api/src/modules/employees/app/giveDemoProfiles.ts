import type { Tx } from "@getbroccoli/sdk/db";
import type {
  PermissionProfile,
  ProfileDefinitions,
  SecurityContext,
} from "@getbroccoli/sdk/security";

import { isCustomProfileKey, permissionProfilesRepository } from "../../../core/security";
import { findDemoEmployeeIdsWithUsers } from "../db";
import { changePermissionProfiles } from "./changePermissionProfiles";

/**
 * Gives each named profile to the demo people among these grants who have a user, skipping every
 * other grant, and records each change in the person's history in `tx`.
 */
export async function giveDemoProfiles(
  ctx: SecurityContext,
  tx: Tx,
  grants: readonly { employeeId: string; profile: PermissionProfile }[],
  definitions: ProfileDefinitions,
): Promise<void> {
  ctx.requireSystem();
  const ids = [...new Set(grants.map(({ employeeId }) => employeeId))];
  const eligible = new Set(await findDemoEmployeeIdsWithUsers(tx, ids));
  const stored = await grantsWithStoredProfiles(tx, grants);
  for (const [profile, employeeIds] of grantsByProfile(stored, eligible)) {
    await changePermissionProfiles(tx, ctx, {
      employeeIds,
      give: [profile],
      remove: [],
      merged: definitions,
      inactive: new Set(),
    });
  }
}

/**
 * The grants whose custom profile is still stored and active: a sandbox copied from a live that
 * predates the profile has none, and one whose owner deactivated it has a deactivated row, skipped
 * as a missing one is, so its people keep only the profiles they can hold.
 */
async function grantsWithStoredProfiles(
  tx: Tx,
  grants: readonly { employeeId: string; profile: PermissionProfile }[],
): Promise<readonly { employeeId: string; profile: PermissionProfile }[]> {
  const keys = [
    ...new Set(
      grants.map(({ profile }) => profile).filter((profile) => isCustomProfileKey(profile)),
    ),
  ];
  if (keys.length === 0) return grants;
  const stored = new Set(
    (await permissionProfilesRepository(tx).findByKeys(keys))
      .filter(({ active }) => active)
      .map(({ key }) => key),
  );
  return grants.filter(({ profile }) => !isCustomProfileKey(profile) || stored.has(profile));
}

/** The eligible people's ids by profile, each id once, in the order the grants name them. */
function grantsByProfile(
  grants: readonly { employeeId: string; profile: PermissionProfile }[],
  eligible: ReadonlySet<string>,
): Map<PermissionProfile, string[]> {
  const byProfile = new Map<PermissionProfile, string[]>();
  for (const { employeeId, profile } of grants) {
    if (!eligible.has(employeeId)) continue;
    const ids = byProfile.get(profile) ?? [];
    if (!ids.includes(employeeId)) {
      ids.push(employeeId);
      byProfile.set(profile, ids);
    }
  }
  return byProfile;
}
