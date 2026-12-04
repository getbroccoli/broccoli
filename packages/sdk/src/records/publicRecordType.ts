import type { RecordType } from "./recordHistory";

/**
 * The stored record type a client names: one without a dot in capitals (`EMPLOYEE` for
 * `employee`), a namespaced one exactly as it is (`acme.fleet.Job`); null for anything else. It
 * only spells the id: whether a module registers the type is the registry's to say.
 */
export function parseRecordType(publicId: string): RecordType | null {
  if (isNamespaced(publicId)) return publicId as RecordType;
  return publicId === publicId.toUpperCase() ? (publicId.toLowerCase() as RecordType) : null;
}

/** The id clients name a stored record type by, the inverse of `parseRecordType`. */
export function publicRecordType(recordType: RecordType): string {
  // Modules add the keys of RecordType, so inside the SDK it has none.
  return isNamespaced(recordType) ? recordType : (recordType as string).toUpperCase();
}

/** A module's own record types carry its id, such as `acme.fleet.Job`; built-in ones never hold a dot. */
function isNamespaced(recordType: string): boolean {
  return recordType.includes(".");
}
