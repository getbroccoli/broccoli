import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { ProfileDefinitions } from "@getbroccoli/sdk/security";

import type { StoredPermissionProfile } from "../../../core/security";

/** The refusal when no permission profile has a key. */
export const NO_PROFILE_REFUSAL = "No permission profile has this key.";

/** The stored custom profile a change writes; refuses a profile kept in code or an unknown key. */
export async function readCustomProfile(
  definitions: ProfileDefinitions,
  key: string,
  load: () => Promise<StoredPermissionProfile | null>,
): Promise<StoredPermissionProfile> {
  if (Object.hasOwn(definitions, key)) {
    throw invalidInput([{ field: "key", code: "not_allowed" }]);
  }
  const stored = await load();
  if (!stored) {
    throw new ApplicationError("NOT_FOUND", NO_PROFILE_REFUSAL);
  }
  if (stored.builtIn) {
    throw invalidInput([{ field: "key", code: "not_allowed" }]);
  }
  return stored;
}
