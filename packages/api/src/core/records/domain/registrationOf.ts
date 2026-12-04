import type { RecordType, RecordTypeRegistration, RecordTypeRegistry } from "@broccoli/sdk/records";

/** The type's registration, read as an own property, so a client's id such as `constructor` names none. */
export function registrationOf(
  registry: RecordTypeRegistry,
  recordType: RecordType,
): RecordTypeRegistration | undefined {
  return Object.hasOwn(registry, recordType) ? registry[recordType] : undefined;
}
