import type { RecordType, RecordTypeRegistration, RecordTypeRegistry } from "@broccoli/sdk/records";
import type { PermissionObject } from "@broccoli/sdk/security";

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

/** The permission objects of a registry's record types, such as the ones a module owns. */
export function permissionObjectsOf(registry: RecordTypeRegistry = {}): PermissionObject[] {
  return Object.entries(registry).flatMap(([recordType, registration]) =>
    registration ? [permissionObjectOf(recordType as RecordType, registration)] : [],
  );
}
