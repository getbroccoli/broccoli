import type { RecordDelete, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { registrationOf } from "../domain";

export function recordSourceOf(
  registry: RecordTypeRegistry,
  { recordType, recordId }: RecordDelete,
) {
  const registration = registrationOf(registry, recordType);
  const port = registration?.port;
  return {
    registration,
    port,
    storage: port?.storage,
    id: registration?.canonicalId(recordId) ?? null,
    label: port?.label ?? recordType,
  };
}
