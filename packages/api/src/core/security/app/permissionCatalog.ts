import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { ProfileDefinitions, RecordAction } from "@getbroccoli/sdk/security";

import type { PermissionCatalog } from "../domain";

/** The stored field names a grant may keep though their fields are inactive, by kind. */
export interface StillNamedFields {
  fields: readonly string[];
  sensitiveFields: readonly string[];
}

/** What one permission object offers grants: its record type and the fields that type lists. */
interface ObjectRegistration {
  recordType: RecordType;
  permissions: { editableFields: readonly string[]; sensitiveFields?: readonly string[] };
}

/**
 * Every object Admin grants, with its actions and the fields a grant may name: its record type's
 * editable and sensitive fields now, and the stored ones `stillNamed` adds, so a grant keeps a field
 * that became inactive; `act_as` is offered only on employees. Read per call, so a field made
 * sensitive later shows without a restart.
 */
export function permissionCatalog(
  definitions: ProfileDefinitions,
  recordTypes: RecordTypeRegistry,
  stillNamed?: (recordType: RecordType) => StillNamedFields,
): PermissionCatalog {
  const registrations = registrationsByObject(recordTypes);
  const catalog = new Map<
    string,
    { actions: RecordAction[]; fields: string[]; sensitiveFields: string[] }
  >();
  for (const grant of definitions.ADMIN.grants) {
    // shortcut: the editor cannot show or save onlyRecords, so no custom profile or built-in edit
    // holds a document grant.
    if (grant.object === "document") continue;
    const registration = registrations.get(grant.object);
    const entry = catalog.get(grant.object) ?? {
      actions: [],
      ...offeredFields(registration, stillNamed),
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

/** The ordinary and sensitive fields a grant may name: the record type's, and the stored inactive ones still named. */
function offeredFields(
  registration: ObjectRegistration | undefined,
  stillNamed: ((recordType: RecordType) => StillNamedFields) | undefined,
): { fields: string[]; sensitiveFields: string[] } {
  const editable = registration?.permissions.editableFields ?? [];
  const sensitive = registration?.permissions.sensitiveFields ?? [];
  const inactive = registration && stillNamed ? stillNamed(registration.recordType) : null;
  return {
    fields: [...editable, ...(inactive?.fields ?? []).filter((id) => !editable.includes(id))],
    sensitiveFields: [
      ...sensitive,
      ...(inactive?.sensitiveFields ?? []).filter((id) => !sensitive.includes(id)),
    ],
  };
}
