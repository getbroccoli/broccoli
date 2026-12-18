import { randomUUID } from "node:crypto";

import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type {
  PermissionObject,
  ProfileDefinitions,
  RecordAction,
} from "@getbroccoli/sdk/security";

import type { CustomFields } from "../../../core/customFields";
import {
  catalogOperations,
  customProfileKey,
  type DeclaredOperation,
  permissionCatalog,
  permissionObjectProperty,
  registrationsByObject,
  type PermissionCatalog,
  type StoredGrant,
} from "../../../core/security";
import type { ProfileGrant } from "../domain";

/** One field the editor's field list offers: its name as grants store it, the custom field's label, and whether it is sensitive. */
export interface PermissionCatalogField {
  name: string;
  label: string | null;
  sensitive: boolean;
}

/** One value of a permission object's registered property, with its label and whether a plain grant withholds it. */
export interface PermissionObjectPropertyValue {
  value: string;
  label: string;
  sensitive: boolean;
}

/** The registered property a permission object's records narrow by, with its values. */
export interface PermissionObjectPropertyEntry {
  name: string;
  values: PermissionObjectPropertyValue[];
}

/** What the grid offers for one permission object. */
export interface PermissionObjectCatalogEntry {
  object: string;
  actions: RecordAction[];
  fields: PermissionCatalogField[];
  property: PermissionObjectPropertyEntry | null;
}

/** One operation the editor may allow, with the module that owns it and its label for the module's ones. */
export interface OperationCatalogEntry {
  key: string;
  module: string | null;
  label: string | null;
  description: string | null;
}

/** Every operation the editor may allow, in code Admin's order: core ones first, then each module's. */
export function operationCatalog(
  definitions: ProfileDefinitions,
  declared: readonly DeclaredOperation[],
): OperationCatalogEntry[] {
  const described = new Map(
    declared.map(({ module, label, description, key }) => [key, { module, label, description }]),
  );
  return catalogOperations(definitions).map((key) => ({
    key,
    module: moduleOf(key),
    label: null,
    description: null,
    ...described.get(key),
  }));
}

/** The module an operation belongs to, from its `<module id>.<NAME>` key; null for a core one. */
function moduleOf(key: string): string | null {
  const separator = key.indexOf(".");
  return separator === -1 ? null : key.slice(0, separator);
}

/** The submitted or copied grants as stored ones, each with its generated key. */
export function grantsToStore(grants: readonly ProfileGrant[]): StoredGrant[] {
  return grants.map((grant) => ({ ...grant, key: customProfileKey(randomUUID()) }));
}

/**
 * The catalog a profile save is checked against: what the grid offers, and the stored fields a grant
 * may keep naming though they are inactive, so a save neither loses them nor fails on them.
 */
export function profileGrantCatalog(
  definitions: ProfileDefinitions,
  recordTypes: RecordTypeRegistry,
  customFields: CustomFields,
): PermissionCatalog {
  return permissionCatalog(definitions, recordTypes, (recordType) => {
    const inactive = (customFields.definitions.known(recordType) ?? []).filter(
      (field) => !field.active,
    );
    return {
      fields: inactive.filter((field) => !field.sensitive).map(({ id }) => id),
      sensitiveFields: inactive.filter((field) => field.sensitive).map(({ id }) => id),
    };
  });
}

/** The catalog's objects with their fields labelled for the editor's field list and their registered property's values. */
export async function permissionObjects(
  catalog: PermissionCatalog,
  recordTypes: RecordTypeRegistry,
  customFields: CustomFields,
): Promise<PermissionObjectCatalogEntry[]> {
  const registrations = registrationsByObject(recordTypes);
  return Promise.all(
    Object.entries(catalog).map(async ([object, { actions, fields, sensitiveFields }]) => {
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
      return {
        object,
        actions: [...actions],
        fields: [...described(false), ...described(true)],
        property: await propertyOf(recordTypes, object),
      };
    }),
  );
}

/** The object's registered property with its static or live values, or null when it registers none. */
async function propertyOf(
  recordTypes: RecordTypeRegistry,
  object: string,
): Promise<PermissionObjectPropertyEntry | null> {
  const property = permissionObjectProperty(recordTypes, object as PermissionObject);
  if (!property) return null;
  const values = "values" in property ? property.values : await property.loadValues();
  return {
    name: property.name,
    values: values.map(({ value, label, sensitive }) => ({ value, label, sensitive })),
  };
}
