import type { Tx } from "@getbroccoli/sdk/db";
import type {
  PermissionProfile,
  ProfileDefinitions,
  SecurityContext,
} from "@getbroccoli/sdk/security";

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
  for (const [profile, employeeIds] of grantsByProfile(grants, eligible)) {
    await changePermissionProfiles(tx, ctx, {
      employeeIds,
      give: [profile],
      remove: [],
      merged: definitions,
      inactive: new Set(),
    });
  }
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
