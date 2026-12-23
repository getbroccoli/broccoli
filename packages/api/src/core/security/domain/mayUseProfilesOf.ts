import type { PermissionProfile } from "@getbroccoli/sdk/security";

/**
 * Whether acting as someone with these profiles adds no right: the owner may give themselves any
 * profile, and anyone else needs to hold every one of theirs.
 */
export function mayUseProfilesOf(
  caller: { isOwner: boolean; profiles: readonly PermissionProfile[] },
  theirs: readonly PermissionProfile[],
): boolean {
  return caller.isOwner || theirs.every((profile) => caller.profiles.includes(profile));
}
