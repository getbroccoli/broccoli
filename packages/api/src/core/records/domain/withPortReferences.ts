import type {
  FieldDescription,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@broccoli/sdk/records";

/**
 * The registrations with each port's person fields referencing employees and its link fields
 * their record type, so history hides a value its reader may not read as the port does.
 */
export function withPortReferences(registry: RecordTypeRegistry): RecordTypeRegistry {
  const referenced: RecordTypeRegistry = {};
  for (const [recordType, registration] of Object.entries(registry)) {
    referenced[recordType as RecordType] = registration?.port
      ? withReferences(registration, registration.port.fields)
      : registration;
  }
  return referenced;
}

function withReferences(
  registration: RecordTypeRegistration,
  fields: readonly FieldDescription[],
): RecordTypeRegistration {
  const references: Partial<Record<string, RecordType>> = {};
  for (const { name, kind, to } of fields) {
    if (kind === "person") references[name] = "employee";
    if (kind === "link") references[name] = to as RecordType;
  }
  return { ...registration, references: { ...references, ...registration.references } };
}
