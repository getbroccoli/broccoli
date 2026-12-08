import {
  type PermissionProfile,
  type ProfileDefinitions,
  profilesOf,
} from "@broccoli/sdk/security";

/** How a person's stored profiles read in history: in the definitions' order, ", "-joined. */
export function permissionProfilesText(
  profiles: readonly PermissionProfile[],
  definitions: ProfileDefinitions,
): string {
  return profilesOf(profiles, false, definitions).join(", ");
}
