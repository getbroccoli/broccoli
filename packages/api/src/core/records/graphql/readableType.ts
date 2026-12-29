import { ApplicationError } from "@getbroccoli/sdk";
import { parseRecordType, type RecordType } from "@getbroccoli/sdk/records";

/**
 * The stored record type a client names; one no type could have reads as a type nobody registered,
 * which every read refuses.
 */
export function readableType(publicId: string): RecordType {
  const recordType = parseRecordType(publicId);
  if (!recordType) throw new ApplicationError("FORBIDDEN", "You cannot read these records.");
  return recordType;
}
