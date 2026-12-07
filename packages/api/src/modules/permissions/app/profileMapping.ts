import type { FieldChange } from "@broccoli/sdk/records";

import type { StoredGrant, StoredPermissionProfile } from "../../../core/security";
import { describeGrants, sameGrants } from "../domain";
import type { EditableProfile } from "./permissionProfileService";

/** A stored custom profile as the editor lists it, with how many people hold it. */
export function storedProfile(
  { key, label, description, added, active, updatedAt }: StoredPermissionProfile,
  peopleCount: number,
): EditableProfile {
  return {
    id: key,
    key,
    label,
    description,
    builtIn: false,
    active,
    grants: added,
    operations: [],
    peopleCount,
    updatedAt: updatedAt.toISOString(),
  };
}

/** Every field a save changed on the loaded profile, in words for its grants. */
export function profileChanges(
  stored: StoredPermissionProfile,
  next: { label: string; description: string | null; added: StoredGrant[] },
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
  return changes;
}
