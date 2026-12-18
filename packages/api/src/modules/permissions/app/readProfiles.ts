import type { Orm } from "@getbroccoli/sdk/db";
import type {
  Operation,
  ProfileDefinition,
  ProfileDefinitions,
  SecurityContext,
} from "@getbroccoli/sdk/security";

import { createOwnerService } from "../../../core/instance";
import {
  catalogOperations,
  effectiveGrants,
  effectiveOperations,
  isModuleCoreGrant,
  permissionProfileRepository,
  permissionProfilesRepository,
  type StoredBuiltInChanges,
  type StoredOperationChanges,
  type StoredPermissionProfile,
  withoutRemovedCoreGrants,
} from "../../../core/security";
import { createEmployeeReadService } from "../../employees";
import { definedLabel, hiddenStoredOperations } from "../domain";
import type { EditableProfile } from "./permissionProfileService";
import { listedCustomProfile } from "./profileMapping";
import { CODE_UPDATED_AT } from "./profileVersion";

const owners = createOwnerService();

/** Every profile Settings lists, with how many people hold it. */
export async function readProfiles(
  ctx: SecurityContext,
  orm: Orm,
  definitions: ProfileDefinitions,
): Promise<EditableProfile[]> {
  const [profiles, assignments, peopleCount, owner] = await Promise.all([
    listProfiles(orm, definitions),
    permissionProfileRepository(orm).countProfiles(),
    createEmployeeReadService({ orm }).countPeople(ctx),
    owners.readOwner(orm),
  ]);
  return profiles.map((profile) => ({
    ...profile,
    peopleCount: peopleCountOf(profile.key, {
      assignments,
      peopleCount,
      ownerExists: owner !== null,
    }),
  }));
}

/** Every built-in, module and custom profile, including a deactivated custom one, without its people count. */
export async function listProfiles(
  orm: Orm,
  definitions: ProfileDefinitions,
): Promise<Omit<EditableProfile, "peopleCount">[]> {
  const rows = await permissionProfilesRepository(orm).list();
  const stored = new Map(rows.map((row) => [row.key, row]));
  const operationCatalog = catalogOperations(definitions);
  const builtInAndModule = Object.entries(definitions).flatMap(([key, definition]) =>
    definition ? [listedDefinition(key, definition, stored.get(key), operationCatalog)] : [],
  );
  const custom = rows
    .filter(({ builtIn }) => !builtIn)
    .toSorted(byLabel)
    .map(listedCustomProfile);
  return [...builtInAndModule, ...custom];
}

/**
 * A code-defined profile as the editor lists it: a built-in's effective grants and operations, plus
 * the stored operations no module offers any more, or a module profile's own.
 */
export function listedDefinition(
  key: string,
  definition: ProfileDefinition,
  row: StoredPermissionProfile | undefined,
  operationCatalog: readonly Operation[],
): Omit<EditableProfile, "peopleCount"> {
  const moduleGrants = definition.builtIn
    ? []
    : withoutRemovedCoreGrants(definition.grants, row?.removed ?? []);
  return {
    id: key,
    key,
    label: definedLabel(key, definition.label),
    description: definition.description ?? null,
    builtIn: definition.builtIn,
    active: row?.active ?? true,
    grants: definition.builtIn
      ? effectiveGrants(definition.grants, row ?? NO_CHANGES)
      : moduleGrants,
    codeGrants: definition.builtIn ? [...definition.grants] : [],
    coreGrants: definition.builtIn ? [] : moduleGrants.filter(isModuleCoreGrant),
    operations: operationsOf(definition, row, operationCatalog),
    codeOperations: definition.builtIn ? [...definition.operations] : [],
    updatedAt: row?.updatedAt.toISOString() ?? CODE_UPDATED_AT,
  };
}

/** The operations the editor ticks for a code profile, then the stored ones no module offers any more. */
function operationsOf(
  definition: ProfileDefinition,
  row: StoredPermissionProfile | undefined,
  operationCatalog: readonly Operation[],
): string[] {
  const effective = definition.builtIn
    ? effectiveOperations(definition.operations, row ?? NO_CHANGES, operationCatalog)
    : [...definition.operations];
  const unavailable =
    row === undefined ? [] : hiddenStoredOperations(row.operationsAdded, operationCatalog);
  return [...effective, ...unavailable];
}

/** How many people hold a profile: everyone for Employee, the owner for Owner, else its assignments. */
function peopleCountOf(
  key: string,
  {
    assignments,
    peopleCount,
    ownerExists,
  }: { assignments: ReadonlyMap<string, number>; peopleCount: number; ownerExists: boolean },
): number {
  if (key === "EMPLOYEE") return peopleCount;
  if (key === "OWNER") return ownerExists ? 1 : 0;
  return assignments.get(key) ?? 0;
}

function byLabel(left: StoredPermissionProfile, right: StoredPermissionProfile): number {
  return left.label.toLowerCase() < right.label.toLowerCase() ? -1 : 1;
}

/** A built-in profile with no row is code's: nothing removed and nothing added. */
const NO_CHANGES: StoredBuiltInChanges & StoredOperationChanges = {
  removed: [],
  added: [],
  operationsAdded: [],
  operationsRemoved: [],
};
