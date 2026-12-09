import { ApplicationError, invalidInput } from "@broccoli/sdk";
import type { Transact } from "@broccoli/sdk/db";
import type { FieldChange, RecordTypeRegistry } from "@broccoli/sdk/records";
import type {
  Operation,
  ProfileDefinition,
  ProfileDefinitions,
  SecurityContext,
} from "@broccoli/sdk/security";

import {
  builtInChanges,
  type DraftGrant,
  effectiveGrants,
  effectiveOperations,
  parseCustomGrants,
  type PermissionCatalog,
  permissionProfileRepository,
  permissionProfilesRepository,
  type StoredBuiltInChanges,
  type StoredOperationChanges,
  type StoredGrant,
  type StoredPermissionProfile,
} from "../../../core/security";
import {
  definedLabel,
  describeGrants,
  describeOperations,
  hiddenStoredGrants,
  hiddenStoredOperations,
  parseOperations,
  sameGrants,
  sameOperations,
} from "../domain";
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
  operations?: unknown;
}

/** What saving a built-in profile needs: the transaction and the profiles code defines. */
interface BuiltInSaveDeps {
  transact: Transact;
  definitions: ProfileDefinitions;
  recordTypes: () => RecordTypeRegistry;
}

/** What a built-in row stores: the code grant keys and operations it drops and the ones it adds. */
interface StoredChanges extends StoredOperationChanges {
  removed: string[];
  added: StoredGrant[];
}

/** A built-in profile with no row is code's: nothing removed and nothing added. */
const NO_CHANGES: StoredBuiltInChanges & StoredOperationChanges = {
  removed: [],
  added: [],
  operationsAdded: [],
  operationsRemoved: [],
};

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
    const changes = storedChanges(
      definition,
      row,
      submitted,
      input.operations,
      catalog,
      definitions.ADMIN.operations,
    );
    const saved = row
      ? await repository.save(key, updatedAt, { label, description: null, ...changes })
      : await repository.insertBuiltIn({ key, active: true, label, ...changes });
    if (!saved) {
      throw profileConflict();
    }
    await appendProfileChange(ctx, tx, {
      operation: "UPDATED",
      profileKey: key,
      changes: [
        ...grantChanges(definition, row, changes),
        ...operationChanges(definition, row, changes, definitions.ADMIN.operations),
      ],
    });
    const counts = await permissionProfileRepository(tx).countProfiles();
    return {
      ...listedDefinition(key, definition, saved, definitions.ADMIN.operations),
      peopleCount: counts.get(key) ?? 0,
    };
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

/** The row's changes to store: a save without grants or operations keeps them, and a save with them diffs code's. */
function storedChanges(
  definition: ProfileDefinition,
  row: StoredPermissionProfile | null,
  submittedGrants: readonly DraftGrant[] | undefined,
  submittedOperations: unknown,
  catalog: PermissionCatalog,
  operationCatalog: readonly Operation[],
): StoredChanges {
  return {
    ...changedGrants(definition, row, submittedGrants, catalog),
    ...changedOperations(definition, row, submittedOperations, operationCatalog),
  };
}

/** The grant changes to store: a save without grants keeps them, and a save with them diffs code's. */
function changedGrants(
  definition: ProfileDefinition,
  row: StoredPermissionProfile | null,
  submitted: readonly DraftGrant[] | undefined,
  catalog: PermissionCatalog,
): Pick<StoredChanges, "removed" | "added"> {
  const removed = row?.removed ?? [];
  const added = row?.added ?? [];
  if (submitted === undefined) {
    return { removed, added };
  }
  const { removed: dropped, added: copies } = builtInChanges(definition.grants, submitted, catalog);
  const codeKeys = new Set(definition.grants.map(({ key }) => key));
  return {
    // A removed key code does not have now stays, so a returning module's grant stays off; so does
    // a stored grant the editor cannot offer.
    removed: [...removed.filter((key) => !codeKeys.has(key)), ...dropped],
    added: [...hiddenStoredGrants(added, catalog), ...grantsToStore(copies)],
  };
}

/** The operation changes to store: a save without operations keeps them, and a save with them diffs code's. */
function changedOperations(
  definition: ProfileDefinition,
  row: StoredPermissionProfile | null,
  submitted: unknown,
  catalog: readonly Operation[],
): StoredOperationChanges {
  const operationsRemoved = row?.operationsRemoved ?? [];
  const operationsAdded = row?.operationsAdded ?? [];
  if (submitted === undefined) {
    return { operationsRemoved, operationsAdded };
  }
  const chosen = parseOperations(submitted, catalog);
  const submittedSet = new Set(chosen);
  const code = new Set<string>(definition.operations);
  return {
    // A removed operation code does not have now stays, so a returning module's operation stays off.
    operationsRemoved: [
      ...operationsRemoved.filter((operation) => !code.has(operation)),
      ...definition.operations.filter((operation) => !submittedSet.has(operation)),
    ],
    operationsAdded: [
      ...hiddenStoredOperations(operationsAdded, catalog),
      ...chosen.filter((operation) => !code.has(operation)),
    ],
  };
}

/** The history words for a built-in save's operations, or none when they give the same. */
function operationChanges(
  definition: ProfileDefinition,
  row: StoredPermissionProfile | null,
  next: StoredOperationChanges,
  catalog: readonly Operation[],
): FieldChange[] {
  const before = effectiveOperations(definition.operations, row ?? NO_CHANGES, catalog);
  const after = effectiveOperations(definition.operations, next, catalog);
  if (sameOperations(before, after)) return [];
  return [
    {
      field: "operations",
      oldValue: describeOperations(before),
      newValue: describeOperations(after),
    },
  ];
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
