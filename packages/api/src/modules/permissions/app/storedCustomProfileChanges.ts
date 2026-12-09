import type { Operation } from "@getbroccoli/sdk/security";

import {
  parseCustomGrants,
  type PermissionCatalog,
  type StoredGrant,
  type StoredPermissionProfile,
} from "../../../core/security";
import { hiddenStoredGrants, hiddenStoredOperations, parseOperations } from "../domain";
import { grantsToStore } from "./profileGrants";

/**
 * A custom profile's stored values after a save: a submitted list replaces what the editor offers,
 * and a stored grant or operation the editor cannot offer stays.
 */
export function storedCustomProfileChanges(
  stored: StoredPermissionProfile,
  input: { description?: string; grants?: unknown; operations?: unknown },
  catalog: PermissionCatalog,
  operations: readonly Operation[],
): { description: string | null; added: StoredGrant[]; operationsAdded: string[] } {
  return {
    description: input.description ?? null,
    added:
      input.grants === undefined
        ? stored.added
        : [
            ...hiddenStoredGrants(stored.added, catalog),
            ...grantsToStore(parseCustomGrants(input.grants, catalog)),
          ],
    operationsAdded:
      input.operations === undefined
        ? stored.operationsAdded
        : [
            ...hiddenStoredOperations(stored.operationsAdded, operations),
            ...parseOperations(input.operations, operations),
          ],
  };
}
