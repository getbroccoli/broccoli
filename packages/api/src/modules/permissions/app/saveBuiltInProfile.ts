import { ApplicationError, invalidInput } from "@broccoli/sdk";
import type { Transact } from "@broccoli/sdk/db";
import type { FieldChange, RecordTypeRegistry } from "@broccoli/sdk/records";
import type {
  ProfileDefinition,
  ProfileDefinitions,
  SecurityContext,
} from "@broccoli/sdk/security";

import {
  builtInChanges,
  type DraftGrant,
  effectiveGrants,
  parseCustomGrants,
  type PermissionCatalog,
  permissionProfileRepository,
  permissionProfilesRepository,
  type StoredBuiltInChanges,
  type StoredGrant,
  type StoredPermissionProfile,
} from "../../../core/security";
import { definedLabel, describeGrants, hiddenStoredGrants, sameGrants } from "../domain";
import type { EditableProfile } from "./permissionProfileService";
import { grantsToStore, permissionCatalog } from "./profileGrants";
import { appendProfileChange } from "./permissionProfileHistory";
import { isCodeVersion, parseUpdatedAt, PROFILE_CONFLICT } from "./profileVersion";
import { listedDefinition } from "./readProfiles";

/** A built-in profile an admin may edit; Owner stays code's. */
type BuiltInProfileKey = "EMPLOYEE" | "ADMIN";

/** What a built-in save carries: the version it loaded, code's label, and the submitted grid. */
interface BuiltInProfileSaveInput {
  updatedAt: string;
  label: string;
  description?: string;
  grants?: unknown;
}

/** What saving a built-in profile needs: the transaction and the profiles code defines. */
interface BuiltInSaveDeps {
  transact: Transact;
  definitions: ProfileDefinitions;
  recordTypes: () => RecordTypeRegistry;
}

/** What a built-in row stores: the code grant keys it drops and the copies it adds. */
interface StoredChanges {
  removed: string[];
  added: StoredGrant[];
}

/** A built-in profile with no row is code's: nothing removed and nothing added. */
const NO_CHANGES: StoredBuiltInChanges = { removed: [], added: [] };

/** Saves Employee or Admin within code's metadata, storing its grant changes and recording them. */
export async function saveBuiltInProfile(
  ctx: SecurityContext,
  { transact, definitions, recordTypes }: BuiltInSaveDeps,
  key: BuiltInProfileKey,
  input: BuiltInProfileSaveInput,
): Promise<EditableProfile> {
  const definition = definitions[key];
  assertBuiltInMetadata(key, definition, input);
  const label = input.label.trim();
  const catalog = permissionCatalog(definitions, recordTypes());
  const updatedAt = parseUpdatedAt(input.updatedAt);
  return transact(async (tx) => {
    const repository = permissionProfilesRepository(tx);
    const row = await repository.find(key);
    if (!row && !isCodeVersion(updatedAt)) {
      throw profileConflict();
    }
    const submitted =
      input.grants === undefined ? undefined : parseCustomGrants(input.grants, catalog);
    const changes = storedChanges(definition, row, submitted, catalog);
    const saved = row
      ? await repository.save(key, updatedAt, { label, description: null, ...changes })
      : await repository.insertBuiltIn({ key, active: true, label, ...changes });
    if (!saved) {
      throw profileConflict();
    }
    await appendProfileChange(ctx, tx, {
      operation: "UPDATED",
      profileKey: key,
      changes: grantChanges(definition, row, changes),
    });
    const counts = await permissionProfileRepository(tx).countProfiles();
    return { ...listedDefinition(key, definition, saved), peopleCount: counts.get(key) ?? 0 };
  });
}

/** Refuses a built-in save that would rename it or give it a description code does not define. */
function assertBuiltInMetadata(
  key: BuiltInProfileKey,
  definition: ProfileDefinition,
  { label, description }: BuiltInProfileSaveInput,
): void {
  if (label.trim() !== definedLabel(key, definition.label)) {
    throw invalidInput([{ field: "label", code: "not_allowed" }]);
  }
  if ((description ?? null) !== (definition.description ?? null)) {
    throw invalidInput([{ field: "description", code: "not_allowed" }]);
  }
}

/** The row's changes to store: a save without grants keeps them, and a save with them diffs code's. */
function storedChanges(
  definition: ProfileDefinition,
  row: StoredPermissionProfile | null,
  submitted: readonly DraftGrant[] | undefined,
  catalog: PermissionCatalog,
): StoredChanges {
  const stored = { removed: row?.removed ?? [], added: row?.added ?? [] };
  if (submitted === undefined) {
    return stored;
  }
  const { removed, added } = builtInChanges(definition.grants, submitted, catalog);
  const codeKeys = new Set(definition.grants.map(({ key }) => key));
  return {
    // A removed key code does not have now stays, so a returning module's grant stays off; so does
    // a stored grant the editor cannot offer.
    removed: [...stored.removed.filter((key) => !codeKeys.has(key)), ...removed],
    added: [...hiddenStoredGrants(stored.added, catalog), ...grantsToStore(added)],
  };
}

/** The history words for a built-in save, which compares the effective grants before and after. */
function grantChanges(
  definition: ProfileDefinition,
  row: StoredPermissionProfile | null,
  next: StoredChanges,
): FieldChange[] {
  const before = effectiveGrants(definition.grants, row ?? NO_CHANGES);
  const after = effectiveGrants(definition.grants, next);
  if (sameGrants(before, after)) return [];
  return [{ field: "grants", oldValue: describeGrants(before), newValue: describeGrants(after) }];
}

function profileConflict(): ApplicationError {
  return new ApplicationError("CONFLICT", PROFILE_CONFLICT);
}
