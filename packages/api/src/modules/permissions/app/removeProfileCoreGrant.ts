import type { Logger } from "@getbroccoli/sdk";
import { invalidInput } from "@getbroccoli/sdk";
import type { Transact, Tx } from "@getbroccoli/sdk/db";
import type {
  Grant,
  ProfileDefinition,
  ProfileDefinitions,
  SecurityContext,
} from "@getbroccoli/sdk/security";

import {
  catalogOperations,
  isCustomProfileKey,
  isModuleCoreGrant,
  permissionProfileRepository,
  permissionProfilesRepository,
  type StoredPermissionProfile,
  withoutRemovedCoreGrants,
} from "../../../core/security";
import { describeGrants } from "../domain";
import type { EditableProfile } from "./permissionProfileService";
import { logProfileChange } from "./profileLog";
import { appendProfileChange } from "./permissionProfileHistory";
import { parseUpdatedAt, profileConflict, refuseMissingBuiltInRow } from "./profileVersion";
import { listedDefinition } from "./readProfiles";

/** What removing a core grant needs: the transaction, the code profiles, and the logging context. */
interface RemoveCoreGrantDeps {
  transact: Transact;
  definitions: ProfileDefinitions;
  logger: Logger;
}

/** The module profile whose core grant is removed and how the write identifies the loaded version. */
export interface RemoveCoreGrantInput {
  key: string;
  updatedAt: string;
  grantKey: string;
}

/** Removes a module core grant as an admin, logging the outcome and recording who changed what. */
export async function removeProfileCoreGrant(
  ctx: SecurityContext,
  deps: RemoveCoreGrantDeps,
  input: RemoveCoreGrantInput,
): Promise<EditableProfile> {
  ctx.require("MANAGE_PERMISSIONS");
  ctx.requireOwnIdentity();
  return logProfileChange(deps.logger, "removeCoreGrant", input.key, () =>
    removeCoreGrant(ctx, deps, input),
  );
}

async function removeCoreGrant(
  ctx: SecurityContext,
  { transact, definitions, logger }: RemoveCoreGrantDeps,
  { key, updatedAt, grantKey }: RemoveCoreGrantInput,
): Promise<EditableProfile> {
  const { definition, target } = coreGrantOf(definitions, key, grantKey);
  const expectedUpdatedAt = parseUpdatedAt(updatedAt);
  const { profile, removed } = await transact((tx) =>
    removeInTransaction(ctx, tx, { definitions, definition, key, grantKey, expectedUpdatedAt }),
  );
  if (removed) {
    logger.info(
      { moduleId: moduleIdOf(key), profileKey: key, grantKey, object: target.object },
      "Core grant removed",
    );
  }
  return profile;
}

/** The module profile and its code core grant, refusing any other key or grant. */
function coreGrantOf(
  definitions: ProfileDefinitions,
  key: string,
  grantKey: string,
): { definition: ProfileDefinition; target: Grant } {
  const definition = definitions[key];
  if (!definition || definition.builtIn || isCustomProfileKey(key)) {
    throw invalidInput([{ field: "key", code: "not_allowed" }]);
  }
  const target = definition.grants.find(
    (grant) => grant.key === grantKey && isModuleCoreGrant(grant),
  );
  if (!target) throw invalidInput([{ field: "grantKey", code: "not_allowed" }]);
  return { definition, target };
}

/** Stores the removal on the code-owned row, appends history when it changed and lists the profile. */
async function removeInTransaction(
  ctx: SecurityContext,
  tx: Tx,
  {
    definitions,
    definition,
    key,
    grantKey,
    expectedUpdatedAt,
  }: {
    definitions: ProfileDefinitions;
    definition: ProfileDefinition;
    key: string;
    grantKey: string;
    expectedUpdatedAt: Date;
  },
): Promise<{ profile: EditableProfile; removed: boolean }> {
  const repository = permissionProfilesRepository(tx);
  const row = await repository.find(key);
  refuseMissingBuiltInRow(row, expectedUpdatedAt);
  if (row && row.updatedAt.getTime() !== expectedUpdatedAt.getTime()) throw profileConflict();
  const removedBefore = row?.removed ?? [];
  if (removedBefore.includes(grantKey)) {
    return {
      profile: await listedProfile(tx, definitions, definition, key, row ?? undefined),
      removed: false,
    };
  }
  const removedAfter = [...removedBefore, grantKey];
  const saved = await saveRemoval(
    repository,
    definition,
    key,
    expectedUpdatedAt,
    row,
    removedAfter,
  );
  if (!saved) throw profileConflict();
  await recordGrantRemoval(ctx, tx, definition, key, removedBefore, removedAfter);
  return {
    profile: await listedProfile(tx, definitions, definition, key, saved),
    removed: true,
  };
}

/** Appends the profile's permissions history line naming the removed core grant. */
function recordGrantRemoval(
  ctx: SecurityContext,
  tx: Tx,
  definition: ProfileDefinition,
  key: string,
  removedBefore: readonly string[],
  removedAfter: readonly string[],
): Promise<void> {
  return appendProfileChange(ctx, tx, {
    operation: "UPDATED",
    profileKey: key,
    changes: [
      {
        field: "grants",
        oldValue: describeGrants(withoutRemovedCoreGrants(definition.grants, removedBefore)),
        newValue: describeGrants(withoutRemovedCoreGrants(definition.grants, removedAfter)),
      },
    ],
  });
}

/** Inserts or updates the code-owned row with the new removed key list. */
function saveRemoval(
  repository: ReturnType<typeof permissionProfilesRepository>,
  definition: ProfileDefinition,
  key: string,
  expectedUpdatedAt: Date,
  row: StoredPermissionProfile | null,
  removed: readonly string[],
): Promise<StoredPermissionProfile | null> {
  if (!row) {
    return repository.insertBuiltIn({
      key,
      active: true,
      label: definition.label ?? key,
      removed: [...removed],
      added: [],
      operationsAdded: [],
      operationsRemoved: [],
    });
  }
  return repository.save(key, expectedUpdatedAt, {
    label: definition.label ?? key,
    description: null,
    removed: [...removed],
    added: row.added,
    operationsAdded: row.operationsAdded,
    operationsRemoved: row.operationsRemoved,
  });
}

/** The module profile as listed after the write, with its people count. */
async function listedProfile(
  tx: Tx,
  definitions: ProfileDefinitions,
  definition: ProfileDefinition,
  key: string,
  row: StoredPermissionProfile | undefined,
): Promise<EditableProfile> {
  const counts = await permissionProfileRepository(tx).countProfiles();
  return {
    ...listedDefinition(key, definition, row, catalogOperations(definitions)),
    peopleCount: counts.get(key) ?? 0,
  };
}

/** The module that declared a module profile, from the key before its `<NAME>` suffix. */
function moduleIdOf(profileKey: string): string {
  const separator = profileKey.lastIndexOf(".");
  return separator === -1 ? profileKey : profileKey.slice(0, separator);
}
