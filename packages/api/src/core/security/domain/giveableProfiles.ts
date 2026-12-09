import { invalidInput } from "@broccoli/sdk";
import {
  parseGivenProfiles,
  type PermissionProfile,
  type ProfileDefinitions,
} from "@broccoli/sdk/security";

/** The profiles a workspace gives: every loaded one, and the keys an admin may give. */
export interface GiveableProfiles {
  /** Every loaded profile; a deactivated built-in keeps its key and gives nothing. */
  definitions: ProfileDefinitions;
  /** The built-in profiles a deactivation switched off: they stay loaded but cannot be given. */
  inactive: ReadonlySet<PermissionProfile>;
  /** What an admin may give, and what a replace keeps: Owner and a deactivated profile are outside. */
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
