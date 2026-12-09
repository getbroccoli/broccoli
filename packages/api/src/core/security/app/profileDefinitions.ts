import type { Orm, Tx } from "@broccoli/sdk/db";
import type {
  Grant,
  PermissionProfile,
  ProfileDefinition,
  ProfileDefinitions,
} from "@broccoli/sdk/security";

import { permissionProfilesRepository, type StoredPermissionProfile } from "../db";
import { effectiveGrants, type GiveableProfiles } from "../domain";

/**
 * The built-in and module definitions `base` with the stored built-in changes applied and every
 * active stored custom profile added as `{ builtIn: false, label, description, grants: added,
 * operations: [] }`. A missing built-in row means its code definition, and a deactivated one keeps
 * its key with no grants and no operations.
 */
export async function readProfileDefinitions(
  orm: Orm | Tx,
  base: ProfileDefinitions,
): Promise<ProfileDefinitions> {
  return mergeProfileDefinitions(base, await permissionProfilesRepository(orm).list());
}

/**
 * The definitions the person panel lists: `readProfileDefinitions` plus every deactivated stored
 * custom profile, which keeps its key and label but gives nothing. Never read a security context
 * from these.
 */
export async function readListedProfileDefinitions(
  orm: Orm | Tx,
  base: ProfileDefinitions,
): Promise<ProfileDefinitions> {
  return mergeProfileDefinitions(base, await permissionProfilesRepository(orm).list(), {
    includeDeactivatedCustom: true,
  });
}

/** The definitions a workspace gives from, with the keys an admin may give and a replace covers. */
export async function readGiveableProfiles(
  orm: Orm | Tx,
  base: ProfileDefinitions,
): Promise<GiveableProfiles> {
  const rows = await permissionProfilesRepository(orm).list();
  const definitions = mergeProfileDefinitions(base, rows, { includeDeactivatedCustom: true });
  const inactive = new Set<PermissionProfile>(
    rows.filter(({ active }) => !active).map(({ key }) => key),
  );
  const assignable = new Set(
    Object.keys(definitions).filter((key) => key !== "OWNER" && !inactive.has(key)),
  );
  return { definitions, inactive, assignable };
}

/** The definitions `base` with the stored rows applied; callers that also read the rows pass the same ones. */
export function mergeProfileDefinitions(
  base: ProfileDefinitions,
  rows: StoredPermissionProfile[],
  { includeDeactivatedCustom = false }: { includeDeactivatedCustom?: boolean } = {},
): ProfileDefinitions {
  const builtIn = Object.fromEntries(
    rows
      .filter(({ builtIn: isBuiltIn, key }) => isBuiltIn && isStoredBuiltIn(key))
      .map((row) => [row.key, withStoredChanges(base[row.key]!, row)]),
  );
  const custom = Object.fromEntries(
    rows
      .filter(({ builtIn, active }) => !builtIn && (active || includeDeactivatedCustom))
      .sort((left, right) => (left.label.toLowerCase() < right.label.toLowerCase() ? -1 : 1))
      .map(({ key, label, description, added, active }) => [
        key,
        {
          builtIn: false,
          label,
          description: description ?? undefined,
          // A switched-off profile gives nothing; a stored grant on an object no module offers matches no record.
          grants: active ? (added as Grant[]) : [],
          operations: [],
        },
      ]),
  );
  return { ...base, ...builtIn, ...custom };
}

/** A built-in definition with its stored row applied; deactivated, it keeps the key and gives nothing. */
function withStoredChanges(
  definition: ProfileDefinition,
  row: StoredPermissionProfile,
): ProfileDefinition {
  return {
    ...definition,
    grants: row.active ? effectiveGrants(definition.grants, row) : [],
    operations: row.active ? [...definition.operations] : [],
  };
}

/** Whether a stored row may change this key: Employee and Admin, never Owner or a module profile. */
function isStoredBuiltIn(key: string): key is "EMPLOYEE" | "ADMIN" {
  return key === "EMPLOYEE" || key === "ADMIN";
}
