import type { Operation } from "@getbroccoli/sdk/security";

import {
  parseCustomGrants,
  type PermissionCatalog,
  type StoredGrant,
  type StoredPermissionProfile,
} from "../../../core/security";
import { hiddenStoredOperations, parseOperations } from "../domain";
import { grantsToStore } from "./profileGrants";

/**
 * A custom profile's stored values after a save: a submitted grant list replaces the stored one, so
 * omitting a grant removes it, while a stored operation the editor cannot offer stays.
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
        : grantsToStore(parseCustomGrants(input.grants, catalog, stored.added)),
    operationsAdded:
      input.operations === undefined
        ? stored.operationsAdded
        : [
            ...hiddenStoredOperations(stored.operationsAdded, operations),
            ...parseOperations(input.operations, operations),
          ],
  };
}
