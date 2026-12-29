import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { type CustomField, type CustomFieldHosts, refusal } from "../domain";

/** The names a declaration's `on` may give each host: its record type key, and its GraphQL type unless modules share it. */
export function hostsOf(recordTypes: RecordTypeRegistry): CustomFieldHosts {
  return new Map<string, RecordType>(
    Object.entries(recordTypes).flatMap(([recordType, registration]) => {
      if (!registration?.customFields) return [];
      const host = recordType as RecordType;
      const key: [string, RecordType] = [recordType, host];
      return registration.graphqlType === RECORD_ROW
        ? [key]
        : [key, [registration.graphqlType, host]];
    }),
  );
}

/** The GraphQL type module records all share, which tells no two of them apart. */
const RECORD_ROW = "RecordRow";

/** Refuses a sensitive field on a record type with no permissions that could grant it, such as Task. */
export function refuseUngrantableSensitive(
  fields: readonly CustomField[],
  recordTypes: RecordTypeRegistry,
): void {
  const field = fields.find(
    ({ sensitive, recordType }) => sensitive && !("permissions" in recordTypes[recordType]!),
  );
  if (field) {
    throw refusal(
      field.module,
      field.id,
      `is sensitive on ${field.on}, which grants no permissions`,
    );
  }
}
