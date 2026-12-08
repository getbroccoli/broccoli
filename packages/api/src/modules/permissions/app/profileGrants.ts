import { randomUUID } from "node:crypto";

import type { RecordType, RecordTypeRegistry } from "@broccoli/sdk/records";
import type { ProfileDefinitions, RecordAction } from "@broccoli/sdk/security";

import type { CustomFields } from "../../../core/customFields";
import { customProfileKey, type PermissionCatalog, type StoredGrant } from "../../../core/security";
import type { ProfileGrant } from "../domain";

/** One field the editor's field list offers: its name as grants store it, the custom field's label, and whether it is sensitive. */
export interface PermissionCatalogField {
  name: string;
  label: string | null;
  sensitive: boolean;
}

/** What the grid offers for one permission object. */
export interface PermissionObjectCatalogEntry {
  object: string;
  actions: RecordAction[];
  fields: PermissionCatalogField[];
}

/** The submitted or copied grants as stored ones, each with its generated key. */
export function grantsToStore(grants: readonly ProfileGrant[]): StoredGrant[] {
  return grants.map((grant) => ({ ...grant, key: customProfileKey(randomUUID()) }));
}

/**
 * Every object Admin grants, with its actions and the fields its record type offers now; `act_as` is
 * offered only on employees. Read per call, so a field made sensitive later shows without a restart.
 */
export function permissionCatalog(
  definitions: ProfileDefinitions,
  recordTypes: RecordTypeRegistry,
): PermissionCatalog {
  const registrations = registrationsByObject(recordTypes);
  const catalog = new Map<
    string,
    { actions: RecordAction[]; fields: string[]; sensitiveFields: string[] }
  >();
  for (const grant of definitions.ADMIN.grants) {
    const entry = catalog.get(grant.object) ?? {
      actions: [],
      fields: [...(registrations.get(grant.object)?.permissions.editableFields ?? [])],
      sensitiveFields: [...(registrations.get(grant.object)?.permissions.sensitiveFields ?? [])],
    };
    for (const action of grant.actions) {
      if (action === "act_as" && grant.object !== "employee") continue;
      if (!entry.actions.includes(action)) entry.actions.push(action);
    }
    catalog.set(grant.object, entry);
  }
  return Object.fromEntries(catalog);
}

/** The catalog's objects with their fields labelled for the editor's field list. */
export function permissionObjects(
  catalog: PermissionCatalog,
  recordTypes: RecordTypeRegistry,
  customFields: CustomFields,
): PermissionObjectCatalogEntry[] {
  const registrations = registrationsByObject(recordTypes);
  return Object.entries(catalog).map(([object, { actions, fields, sensitiveFields }]) => {
    const registration = registrations.get(object);
    const labels = new Map(
      (registration ? customFields.activeFields(registration.recordType) : []).map(
        ({ id, label }) => [id, label],
      ),
    );
    const described = (sensitive: boolean) =>
      (sensitive ? sensitiveFields : fields).map((name) => ({
        name,
        label: labels.get(name) ?? null,
        sensitive,
      }));
    return { object, actions: [...actions], fields: [...described(false), ...described(true)] };
  });
}

/** The record type registration each permission object reads its fields from. */
function registrationsByObject(recordTypes: RecordTypeRegistry) {
  const byObject = new Map<
    string,
    {
      recordType: RecordType;
      permissions: { editableFields: readonly string[]; sensitiveFields?: readonly string[] };
    }
  >();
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
