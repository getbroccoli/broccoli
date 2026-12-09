import { invalidInput } from "@getbroccoli/sdk";
import {
  parseGivenProfiles,
  type PermissionProfile,
  type ProfileDefinitions,
} from "@getbroccoli/sdk/security";

/** The profiles a workspace gives: every listed one, and the keys an admin may give. */
export interface GiveableProfiles {
  /** Every listed profile; a deactivated one keeps its key and label and gives nothing. */
  definitions: ProfileDefinitions;
  /** The stored profiles a deactivation switched off, built-in or custom: listed but not newly given. */
  inactive: ReadonlySet<PermissionProfile>;
  /** What an admin may give: Owner and a deactivated profile are outside. */
  assignable: ReadonlySet<PermissionProfile>;
}

/** The profiles to give, each once and never the default; refuses one an admin may not give. */
export function parseGiveableProfiles(
  profiles: readonly PermissionProfile[],
  { definitions, assignable }: GiveableProfiles,
): PermissionProfile[] {
  if (profiles.some((profile) => !assignable.has(profile))) {
    throw invalidInput([{ field: "profiles", code: "not_assignable" }]);
  }
  return parseGivenProfiles(profiles, definitions);
}
