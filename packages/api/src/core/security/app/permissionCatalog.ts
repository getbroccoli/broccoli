import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { ProfileDefinitions, RecordAction } from "@getbroccoli/sdk/security";

import type { PermissionCatalog } from "../domain";

/** What one permission object offers grants: its record type and the fields that type lists. */
interface ObjectRegistration {
  recordType: RecordType;
  permissions: { editableFields: readonly string[]; sensitiveFields?: readonly string[] };
}

/**
 * Every object Admin grants, with its actions and the fields a grant may name: its record type's
 * editable fields now, and the stored ones `stillNamed` adds, so a grant keeps a field that became
 * inactive. `act_as` is offered only on employees. Read per call, so a field made sensitive later
 * shows without a restart.
 */
export function permissionCatalog(
  definitions: ProfileDefinitions,
  recordTypes: RecordTypeRegistry,
  stillNamed?: (recordType: RecordType) => readonly string[],
): PermissionCatalog {
  const registrations = registrationsByObject(recordTypes);
  const catalog = new Map<
    string,
    { actions: RecordAction[]; fields: string[]; sensitiveFields: string[] }
  >();
  for (const grant of definitions.ADMIN.grants) {
    // shortcut: no custom profile holds a document grant until sensitive categories make one safe.
    if (grant.object === "document") continue;
    const registration = registrations.get(grant.object);
    const entry = catalog.get(grant.object) ?? {
      actions: [],
      fields: offeredFields(registration, stillNamed),
      sensitiveFields: [...(registration?.permissions.sensitiveFields ?? [])],
    };
    for (const action of grant.actions) {
      if (action === "act_as" && grant.object !== "employee") continue;
      if (!entry.actions.includes(action)) entry.actions.push(action);
    }
    catalog.set(grant.object, entry);
  }
  return Object.fromEntries(catalog);
}

/** The record type registration each permission object reads its fields from. */
export function registrationsByObject(
  recordTypes: RecordTypeRegistry,
): Map<string, ObjectRegistration> {
  const byObject = new Map<string, ObjectRegistration>();
  for (const [recordType, registration] of Object.entries(recordTypes)) {
    if (!registration || !("permissions" in registration)) continue;
    if (byObject.has(registration.permissions.object)) continue;
    byObject.set(registration.permissions.object, {
      recordType: recordType as RecordType,
      permissions: registration.permissions,
    });
  }
  return byObject;
}

/** The ordinary fields a grant may name: the editable ones, and the stored inactive ones still named. */
function offeredFields(
  registration: ObjectRegistration | undefined,
  stillNamed: ((recordType: RecordType) => readonly string[]) | undefined,
): string[] {
  if (!registration) return [];
  const editable = registration.permissions.editableFields;
  const inactive = stillNamed?.(registration.recordType) ?? [];
  return [...editable, ...inactive.filter((id) => !editable.includes(id))];
}
