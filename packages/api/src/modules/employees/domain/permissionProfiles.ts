import {
  type PermissionProfile,
  type ProfileDefinitions,
  profilesOf,
} from "@getbroccoli/sdk/security";

/**
 * How a person's stored profiles read in history: the loaded ones in the definitions' order, then
 * the stored keys no definition loads, ", "-joined.
 */
export function permissionProfilesText(
  profiles: readonly PermissionProfile[],
  definitions: ProfileDefinitions,
): string {
  const loaded = profilesOf(profiles, false, definitions);
  const unloaded = [...new Set(profiles)]
    .filter((profile) => !Object.hasOwn(definitions, profile))
    .toSorted();
  return [...loaded, ...unloaded].join(", ");
}
