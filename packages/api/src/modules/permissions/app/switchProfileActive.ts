import { invalidInput } from "@getbroccoli/sdk";
import type { Transact, Tx } from "@getbroccoli/sdk/db";
import type { FieldChange } from "@getbroccoli/sdk/records";
import type { ProfileDefinitions, SecurityContext } from "@getbroccoli/sdk/security";

import {
  catalogOperations,
  permissionProfileRepository,
  permissionProfilesRepository,
} from "../../../core/security";
import { definedLabel } from "../domain";
import type { EditableProfile } from "./permissionProfileService";
import { appendProfileChange } from "./permissionProfileHistory";
import { parseUpdatedAt, profileConflict, refuseMissingBuiltInRow } from "./profileVersion";
import { readCustomProfile } from "./readCustomProfile";
import { listedDefinition } from "./readProfiles";
import { storedProfile } from "./profileMapping";

/** What switching a profile needs: the transaction and the profiles code defines. */
interface SetActiveDeps {
  transact: Transact;
  definitions: ProfileDefinitions;
}

/**
 * Switches Admin or a custom profile on or off when it still has the `updatedAt` the caller
 * loaded, records the change and returns the profile.
 */
export async function switchProfileActive(
  ctx: SecurityContext,
  { transact, definitions }: SetActiveDeps,
  key: string,
  active: boolean,
  updatedAt: string,
): Promise<EditableProfile> {
  const expectedUpdatedAt = parseUpdatedAt(updatedAt);
  return transact(async (tx) =>
    Object.hasOwn(definitions, key)
      ? switchBuiltIn(ctx, tx, definitions, key, active, expectedUpdatedAt)
      : switchCustom(ctx, tx, definitions, key, active, expectedUpdatedAt),
  );
}

/** Switches Admin, stored for the first time when its row does not exist, and keeps Owner in code. */
async function switchBuiltIn(
  ctx: SecurityContext,
  tx: Tx,
  definitions: ProfileDefinitions,
  key: string,
  active: boolean,
  expectedUpdatedAt: Date,
): Promise<EditableProfile> {
  if (key !== "ADMIN") {
    throw invalidInput([{ field: "key", code: "not_allowed" }]);
  }
  const definition = definitions.ADMIN;
  const repository = permissionProfilesRepository(tx);
  const before = await repository.lock(key);
  refuseMissingBuiltInRow(before, expectedUpdatedAt);
  const row = before
    ? await repository.setActive(key, active, expectedUpdatedAt)
    : await repository.insertBuiltIn({
        key,
        active,
        label: definedLabel(key, definition.label),
        removed: [],
        added: [],
        operationsAdded: [],
        operationsRemoved: [],
      });
  if (!row) {
    throw profileConflict();
  }
  await appendProfileChange(ctx, tx, {
    operation: "UPDATED",
    profileKey: key,
    changes: activeChange(before?.active ?? true, active),
  });
  const counts = await permissionProfileRepository(tx).countProfiles();
  return {
    ...listedDefinition(key, definition, row, catalogOperations(definitions)),
    peopleCount: counts.get(key) ?? 0,
  };
}

/** Switches a stored custom profile on or off and records it. */
async function switchCustom(
  ctx: SecurityContext,
  tx: Tx,
  definitions: ProfileDefinitions,
  key: string,
  active: boolean,
  expectedUpdatedAt: Date,
): Promise<EditableProfile> {
  const repository = permissionProfilesRepository(tx);
  const stored = await readCustomProfile(definitions, key, () => repository.lock(key));
  const row = await repository.setActive(key, active, expectedUpdatedAt);
  // The lock found the profile, so a null here is another writer's change since the caller looked.
  if (!row) {
    throw profileConflict();
  }
  await appendProfileChange(ctx, tx, {
    operation: "UPDATED",
    profileKey: key,
    changes: activeChange(stored.active, active),
  });
  const counts = await permissionProfileRepository(tx).countProfiles();
  return storedProfile(row, counts.get(key) ?? 0);
}

/** The history line a switch writes, or none when the profile already had that state. */
function activeChange(before: boolean, after: boolean): FieldChange[] {
  return before === after
    ? []
    : [{ field: "active", oldValue: String(before), newValue: String(after) }];
}
