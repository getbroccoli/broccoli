import type { RecordType } from "@getbroccoli/sdk/records";

/** The module that owns the record type: its key without the type's name, or `broccoli` for the types core registers. */
export function moduleOfRecordType(recordType: RecordType): string {
  const separator = recordType.lastIndexOf(".");
  return separator === -1 ? CORE_MODULE : recordType.slice(0, separator);
}

/** The module whose record types core registers: People and Tasks come with Broccoli. */
const CORE_MODULE = "broccoli";
