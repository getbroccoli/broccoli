import type { RecordProperty, RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { PermissionObject, ProfileDefinitions, RecordAction } from "@getbroccoli/sdk/security";

import type { PermissionCatalog, PermissionObjectProperty } from "../domain";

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
  const narrowedObjects = new Set(
    Object.values(definitions).flatMap((profile) =>
      (profile?.grants ?? []).flatMap(({ object, onlyRecords }) =>
        onlyRecords === undefined ? [] : [object],
      ),
    ),
  );
  const catalog = new Map<
    string,
    { actions: RecordAction[]; fields: string[]; sensitiveFields: string[] }
  >();
  for (const grant of definitions.ADMIN.grants) {
    // shortcut: The editor cannot preserve onlyRecords. Offer these objects once it can.
    if (grant.object === "document" || narrowedObjects.has(grant.object)) continue;
    // Bank details are granted only by code: built-in profiles and module core grants.
    if (grant.object === "bank_account") continue;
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

/**
 * The property a permission object's record types agree on, or null when none registers one.
 */
export function permissionObjectProperty(
  recordTypes: RecordTypeRegistry,
  object: PermissionObject,
): PermissionObjectProperty | null {
  let property: RecordProperty | undefined;
  for (const registration of Object.values(recordTypes)) {
    if (!registration || !("permissions" in registration)) continue;
    if (registration.permissions.object !== object) continue;
    if (!registration.property) continue;
    if (property && !sameProperty(property, registration.property)) {
      throw new Error(`Permission object ${object} registers incompatible record properties.`);
    }
    property ??= registration.property;
  }
  if (!property) return null;
  const { name, values, loadValues } = property;
  return values === undefined ? { name, loadValues } : { name, values };
}

function sameProperty(left: RecordProperty, right: RecordProperty): boolean {
  if (left.name !== right.name) return false;
  if (left.values === undefined || right.values === undefined) {
    return left.loadValues === right.loadValues;
  }
  if (left.values.length !== right.values.length) return false;
  const remaining = [...right.values];
  return left.values.every(({ value, label, sensitive }) => {
    const index = remaining.findIndex(
      (each) => each.value === value && each.label === label && each.sensitive === sensitive,
    );
    if (index < 0) return false;
    remaining.splice(index, 1);
    return true;
  });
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
