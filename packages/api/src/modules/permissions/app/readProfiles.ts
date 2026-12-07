import type { Orm } from "@broccoli/sdk/db";
import type {
  ProfileDefinition,
  ProfileDefinitions,
  SecurityContext,
} from "@broccoli/sdk/security";

import { createOwnerService } from "../../../core/instance";
import {
  permissionProfileRepository,
  permissionProfilesRepository,
  type StoredPermissionProfile,
} from "../../../core/security";
import { createEmployeeReadService } from "../../employees";
import { definedLabel } from "../domain";
import type { EditableProfile } from "./permissionProfileService";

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
    createOwnerService().readOwner(orm),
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
  const builtInAndModule = Object.entries(definitions).flatMap(([key, definition]) =>
    definition ? [listedDefinition(key, definition, stored.get(key))] : [],
  );
  const custom = rows
    .filter(({ builtIn }) => !builtIn)
    .toSorted(byLabel)
    .map(listedCustomProfile);
  return [...builtInAndModule, ...custom];
}

function listedDefinition(
  key: string,
  definition: ProfileDefinition,
  row: StoredPermissionProfile | undefined,
): Omit<EditableProfile, "peopleCount"> {
  return {
    id: key,
    key,
    label: definedLabel(key, definition.label),
    description: definition.description ?? null,
    builtIn: definition.builtIn,
    active: row?.active ?? true,
    grants: [...definition.grants],
    operations: [...definition.operations],
    updatedAt: row?.updatedAt.toISOString() ?? CODE_UPDATED_AT,
  };
}

function listedCustomProfile(row: StoredPermissionProfile): Omit<EditableProfile, "peopleCount"> {
  return {
    id: row.key,
    key: row.key,
    label: row.label,
    description: row.description,
    builtIn: false,
    active: row.active,
    grants: row.added,
    operations: [],
    updatedAt: row.updatedAt.toISOString(),
  };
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

/** The version shown for a profile that lives in code; saving it is refused, so it never changes. */
const CODE_UPDATED_AT = "1970-01-01T00:00:00.000Z";
