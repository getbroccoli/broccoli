import type { Orm, Tx } from "@broccoli/sdk/db";
import type { Grant, ProfileDefinitions } from "@broccoli/sdk/security";

import { permissionProfilesRepository, type StoredPermissionProfile } from "../db";

/**
 * The built-in and module definitions `base` with every active stored custom profile added as
 * `{ builtIn: false, label, description, grants: added, operations: [] }`.
 */
export async function readProfileDefinitions(
  orm: Orm | Tx,
  base: ProfileDefinitions,
): Promise<ProfileDefinitions> {
  return mergeProfileDefinitions(base, await permissionProfilesRepository(orm).list());
}

/** The definitions `base` with the stored rows added; callers that also read the rows pass the same ones. */
export function mergeProfileDefinitions(
  base: ProfileDefinitions,
  rows: StoredPermissionProfile[],
): ProfileDefinitions {
  const custom = Object.fromEntries(
    rows
      .filter(({ builtIn, active }) => !builtIn && active)
      .sort((left, right) => (left.label.toLowerCase() < right.label.toLowerCase() ? -1 : 1))
      .map(({ key, label, description, added }) => [
        key,
        {
          builtIn: false,
          label,
          description: description ?? undefined,
          // A stored grant on an object no module offers matches no record, so security never uses it.
          grants: added as Grant[],
          operations: [],
        },
      ]),
  );
  return { ...base, ...custom };
}
