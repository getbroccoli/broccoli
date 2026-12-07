import type { Orm, Tx } from "@broccoli/sdk/db";
import type { Grant, ProfileDefinitions } from "@broccoli/sdk/security";

import { permissionProfilesRepository } from "../db";

/**
 * The built-in and module definitions `base` with every active stored custom profile added as
 * `{ builtIn: false, label, description, grants: added, operations: [] }`.
 */
export async function readProfileDefinitions(
  orm: Orm | Tx,
  base: ProfileDefinitions,
): Promise<ProfileDefinitions> {
  const rows = (await permissionProfilesRepository(orm).list())
    .filter(({ builtIn, active }) => !builtIn && active)
    .sort((left, right) => (left.label.toLowerCase() < right.label.toLowerCase() ? -1 : 1));
  const custom = Object.fromEntries(
    rows.map(({ key, label, description, added }) => [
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
