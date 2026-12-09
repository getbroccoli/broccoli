import { ApplicationError, invalidInput } from "@broccoli/sdk";
import type { Transact, Tx } from "@broccoli/sdk/db";
import type { FieldChange } from "@broccoli/sdk/records";
import type { ProfileDefinitions, SecurityContext } from "@broccoli/sdk/security";

import {
  catalogOperations,
  permissionProfileRepository,
  permissionProfilesRepository,
} from "../../../core/security";
import { definedLabel } from "../domain";
import type { EditableProfile } from "./permissionProfileService";
import { appendProfileChange } from "./permissionProfileHistory";
import { PROFILE_CONFLICT } from "./profileVersion";
import { NO_PROFILE_REFUSAL, readCustomProfile } from "./readCustomProfile";
import { listedDefinition } from "./readProfiles";
import { storedProfile } from "./profileMapping";

/** What switching a profile needs: the transaction and the profiles code defines. */
interface SetActiveDeps {
  transact: Transact;
  definitions: ProfileDefinitions;
}

/** Switches Admin or a custom profile on or off, records the change and returns the profile. */
export async function switchProfileActive(
  ctx: SecurityContext,
  { transact, definitions }: SetActiveDeps,
  key: string,
  active: boolean,
): Promise<EditableProfile> {
  return transact(async (tx) =>
    Object.hasOwn(definitions, key)
      ? switchBuiltIn(ctx, tx, definitions, key, active)
      : switchCustom(ctx, tx, definitions, key, active),
  );
}

/** Switches Admin, stored for the first time when its row does not exist, and keeps Owner in code. */
async function switchBuiltIn(
  ctx: SecurityContext,
  tx: Tx,
  definitions: ProfileDefinitions,
  key: string,
  active: boolean,
): Promise<EditableProfile> {
  if (key !== "ADMIN") {
    throw invalidInput([{ field: "key", code: "not_allowed" }]);
  }
  const definition = definitions.ADMIN;
  const repository = permissionProfilesRepository(tx);
  const before = await repository.lock(key);
  const row = before
    ? await repository.setActive(key, active)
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
): Promise<EditableProfile> {
  const repository = permissionProfilesRepository(tx);
  const stored = await readCustomProfile(definitions, key, () => repository.lock(key));
  const row = await repository.setActive(key, active);
  if (!row) {
    throw new ApplicationError("NOT_FOUND", NO_PROFILE_REFUSAL);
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

function profileConflict(): ApplicationError {
  return new ApplicationError("CONFLICT", PROFILE_CONFLICT);
}
