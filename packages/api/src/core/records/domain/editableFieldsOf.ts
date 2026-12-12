import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";

/** The fields a record type's updates may change, as a scoped type's permissions or its own rule names them. */
export function editableFieldsOf(registration: RecordTypeRegistration): readonly string[] {
  return "permissions" in registration
    ? registration.permissions.editableFields
    : (registration.editableFields ?? []);
}
