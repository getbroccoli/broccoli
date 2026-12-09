import type {
  RecordCustomFields,
  RecordPort,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { PermissionObject } from "@getbroccoli/sdk/security";

/** The type's registration, read as an own property, so a client's id such as `constructor` names none. */
export function registrationOf(
  registry: RecordTypeRegistry,
  recordType: RecordType,
): RecordTypeRegistration | undefined {
  return Object.hasOwn(registry, recordType) ? registry[recordType] : undefined;
}

/**
 * The permission object whose grants govern the type's records: a scoped type's own, else the one
 * its port names, else the type's id, as a built-in's object is named.
 */
export function permissionObjectOf(
  recordType: RecordType,
  registration: RecordTypeRegistration,
): PermissionObject {
  if ("permissions" in registration) return registration.permissions.object;
  return registration.port?.object ?? (recordType as PermissionObject);
}

/** A registration whose custom fields core writes as a person. */
type WritableCustomFields = Extract<RecordTypeRegistration, { permissions: unknown }> & {
  customFields: RecordCustomFields;
  port: RecordPort;
};

/**
 * Whether this registration lets core write its custom fields as a person: it keeps them, its records
 * are scoped and it lists them through a port.
 */
export function takesWritableCustomFields(
  registration: RecordTypeRegistration | undefined,
): registration is WritableCustomFields {
  return !!registration?.customFields && "permissions" in registration && !!registration.port;
}
