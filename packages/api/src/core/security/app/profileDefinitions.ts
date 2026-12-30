import type { Orm, Tx } from "@getbroccoli/sdk/db";
import {
  type Grant,
  type Operation,
  type PermissionProfile,
  type ProfileDefinition,
  type ProfileDefinitions,
  profilesOf,
} from "@getbroccoli/sdk/security";

import {
  permissionProfileRepository,
  permissionProfilesRepository,
  type StoredPermissionProfile,
} from "../db";
import { effectiveGrants, type GiveableProfiles, withoutRemovedCoreGrants } from "../domain";

/** The stored operation changes of a built-in profile row. */
export interface StoredOperationChanges {
  operationsAdded: string[];
  operationsRemoved: string[];
}

/**
 * Reads the profiles that people who have not joined would get by accepting their invite now, by
 * employee; someone whose invite no longer works is left out.
 */
export type ReadInvitedProfiles = (
  employeeIds: readonly string[],
) => Promise<Map<string, PermissionProfile[]>>;

/** The catalog of operations a save may offer: what code Admin gives, which loaded modules add theirs to. */
export function catalogOperations(base: ProfileDefinitions): readonly Operation[] {
  return base.ADMIN.operations;
}

/** The operations a custom profile gives: the stored ones the catalog still offers. */
function offeredOperations(stored: readonly string[], catalog: readonly string[]): Operation[] {
  return stored.filter((operation) => catalog.includes(operation)) as Operation[];
}

/** Code's operations with a built-in row applied: the ones it removes dropped, the catalog's adds following. */
export function effectiveOperations(
  codeOperations: readonly Operation[],
  row: StoredOperationChanges,
  catalog: readonly string[],
): Operation[] {
  const removed = new Set(row.operationsRemoved);
  return [
    ...codeOperations.filter((operation) => !removed.has(operation)),
    ...offeredOperations(row.operationsAdded, catalog),
  ];
}

/** The built-in and module definitions `base` with the stored built-in changes applied and every
 * active stored custom profile added as `{ builtIn: false, label, description, grants: added,
 * operations: offered }`. A missing built-in row means its code definition, and a deactivated one
 * keeps its key with no grants and no operations.
 */
export async function readProfileDefinitions(
  orm: Orm | Tx,
  base: ProfileDefinitions,
): Promise<ProfileDefinitions> {
  return mergeProfileDefinitions(base, await permissionProfilesRepository(orm).list());
}

/**
 * The code grants each active built-in row switches off, by profile key, in code order. A copy's
 * `replaces` cannot say which grant is switched off, so this reads the row's `removed` keys.
 */
export async function readRemovedBuiltInGrants(
  orm: Orm | Tx,
  base: ProfileDefinitions,
): Promise<Map<PermissionProfile, Grant[]>> {
  const rows = (await permissionProfilesRepository(orm).list()).filter(
    (row) => row.builtIn && row.active && isStoredBuiltIn(row.key),
  );
  return new Map(
    rows.flatMap((row) => {
      const dropped = new Set(row.removed);
      const grants = base[row.key]!.grants.filter(({ key }) => dropped.has(key));
      return grants.length > 0 ? [[row.key, grants] as const] : [];
    }),
  );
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

/** An employee and the user they sign in as, null for one who has not joined. */
interface EmployeeUser {
  id: string;
  userId: string | null;
}

/**
 * Reads people and the profiles each was given, by employee: their user's stored ones for one who
 * joined, their invite's for one who has not. It reads the invites before the people, and stored
 * profiles last, so someone who joins meanwhile has one or the other, never neither.
 */
export async function readGivenProfiles<Person extends EmployeeUser>(
  orm: Orm | Tx,
  employeeIds: readonly string[],
  readInvitedProfiles: ReadInvitedProfiles,
  readPeople: (employeeIds: readonly string[]) => Promise<Person[]>,
): Promise<{ people: Person[]; given: Map<string, PermissionProfile[]> }> {
  const invited = await readInvitedProfiles(employeeIds);
  const people = await readPeople(employeeIds);
  const stored = await permissionProfileRepository(orm).findProfiles(
    people.flatMap(({ userId }) => userId ?? []),
  );
  const given = new Map(
    people.map(({ id, userId }) => [
      id,
      (userId === null ? invited.get(id) : stored.get(userId)) ?? [],
    ]),
  );
  return { people, given };
}

/** Each employee's live profiles, by employee: the given ones `definitions` has, and `OWNER` for the owner. */
export function liveProfilesOf(
  people: readonly EmployeeUser[],
  given: ReadonlyMap<string, readonly PermissionProfile[]>,
  ownerUserId: string | null,
  definitions: ProfileDefinitions,
): Map<string, PermissionProfile[]> {
  return new Map(
    people.map(({ id, userId }) => [
      id,
      profilesOf(given.get(id) ?? [], userId !== null && userId === ownerUserId, definitions),
    ]),
  );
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
  const catalog = catalogOperations(base);
  const builtIn = Object.fromEntries(
    rows
      .filter(({ builtIn: isBuiltIn, key }) => isBuiltIn && isStoredBuiltIn(key))
      .map((row) => [row.key, withStoredChanges(base[row.key]!, row, catalog)]),
  );
  const moduleProfiles = Object.fromEntries(
    rows
      .filter(({ builtIn, key }) => builtIn && base[key] !== undefined && !base[key].builtIn)
      .map(({ key, removed }) => [
        key,
        {
          ...base[key]!,
          grants: withoutRemovedCoreGrants(base[key]!.grants, removed),
        },
      ]),
  );
  const custom = Object.fromEntries(
    rows
      .filter(({ builtIn, active }) => !builtIn && (active || includeDeactivatedCustom))
      .sort((left, right) => (left.label.toLowerCase() < right.label.toLowerCase() ? -1 : 1))
      .map(({ key, label, description, added, operationsAdded, active }) => [
        key,
        {
          builtIn: false,
          label,
          description: description ?? undefined,
          // A switched-off profile gives nothing; a stored grant on an object no module offers matches no record.
          grants: active ? (added as Grant[]) : [],
          operations: active ? offeredOperations(operationsAdded, catalog) : [],
        },
      ]),
  );
  return { ...base, ...builtIn, ...moduleProfiles, ...custom };
}

/** A built-in definition with its stored row applied; deactivated, it keeps the key and gives nothing. */
function withStoredChanges(
  definition: ProfileDefinition,
  row: StoredPermissionProfile,
  catalog: readonly Operation[],
): ProfileDefinition {
  return {
    ...definition,
    grants: row.active ? effectiveGrants(definition.grants, row) : [],
    operations: row.active ? effectiveOperations(definition.operations, row, catalog) : [],
  };
}

/** Whether a stored row may change this key: Employee and Admin, never Owner or a module profile. */
function isStoredBuiltIn(key: string): key is "EMPLOYEE" | "ADMIN" {
  return key === "EMPLOYEE" || key === "ADMIN";
}
