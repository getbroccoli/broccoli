import type { FieldChange } from "@getbroccoli/sdk/records";

import type { StoredGrant, StoredPermissionProfile } from "../../../core/security";
import { describeGrants, describeOperations, sameGrants, sameOperations } from "../domain";
import type { EditableProfile } from "./permissionProfileService";

/** A stored custom profile as the editor lists it, without its people count. */
export function listedCustomProfile({
  key,
  label,
  description,
  added,
  operationsAdded,
  active,
  updatedAt,
}: StoredPermissionProfile): Omit<EditableProfile, "peopleCount"> {
  return {
    id: key,
    key,
    label,
    description,
    builtIn: false,
    active,
    grants: added,
    codeGrants: [],
    coreGrants: [],
    operations: operationsAdded,
    codeOperations: [],
    updatedAt: updatedAt.toISOString(),
  };
}

/** A stored custom profile as the editor lists it, with how many people hold it. */
export function storedProfile(row: StoredPermissionProfile, peopleCount: number): EditableProfile {
  return { ...listedCustomProfile(row), peopleCount };
}

/** Every field a save changed on the loaded profile, in words for its grants and operations. */
export function profileChanges(
  stored: StoredPermissionProfile,
  next: {
    label: string;
    description: string | null;
    added: StoredGrant[];
    operationsAdded: string[];
  },
): FieldChange[] {
  const changes: FieldChange[] = [];
  if (stored.label !== next.label) {
    changes.push({ field: "label", oldValue: stored.label, newValue: next.label });
  }
  if (stored.description !== next.description) {
    changes.push({
      field: "description",
      oldValue: stored.description,
      newValue: next.description,
    });
  }
  if (!sameGrants(stored.added, next.added)) {
    changes.push({
      field: "grants",
      oldValue: describeGrants(stored.added),
      newValue: describeGrants(next.added),
    });
  }
  if (!sameOperations(stored.operationsAdded, next.operationsAdded)) {
    changes.push({
      field: "operations",
      oldValue: describeOperations(stored.operationsAdded),
      newValue: describeOperations(next.operationsAdded),
    });
  }
  return changes;
}
