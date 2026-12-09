import type {
  FieldDescription,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";

/**
 * The registrations with each port's person and people fields referencing employees and its link
 * fields their record type, so history hides a value its reader may not read as the port does.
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
  return { ...registration, references: { ...registration.references, ...portReferences(fields) } };
}

/** The record type each person, people and link field of a port references, by field name. */
export function portReferences(fields: readonly FieldDescription[]): Record<string, RecordType> {
  const references: Record<string, RecordType> = {};
  for (const { name, kind, to } of fields) {
    if (kind === "person" || kind === "people") references[name] = "employee";
    if (kind === "link") references[name] = to as RecordType;
  }
  return references;
}
