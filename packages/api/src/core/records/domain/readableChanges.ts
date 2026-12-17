import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import {
  isInRecordScope,
  type RecordValue,
  type SecurityContext,
  type Subject,
} from "@getbroccoli/sdk/security";

import { readableAmong } from "./readableAmong";
import { registrationOf } from "./registrationOf";

interface Change {
  recordType: RecordType;
  recordId: string;
  fields: readonly string[];
  deletedRecordAccess?: { subject: Subject; record: RecordValue };
}

/**
 * The changes among these the caller may read, as their history reads them: those of records the
 * caller reads, without a change of only fields hidden from them. A type nobody registered reads as none.
 */
export async function readableChanges<T extends Change>(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  changes: readonly T[],
): Promise<T[]> {
  const readable: T[] = [];
  for (const type of new Set(changes.map(({ recordType }) => recordType))) {
    const ofType = changes.filter(({ recordType }) => recordType === type);
    const ids = [
      ...new Set(
        ofType.flatMap(({ recordId, deletedRecordAccess }) =>
          deletedRecordAccess ? [] : [recordId],
        ),
      ),
    ];
    const registration = registrationOf(registry, type);
    const isReadable = await readableAmong(ctx, registration, ids);
    const hidden = await registration?.hiddenFields?.(ctx, ids);
    for (const change of ofType) {
      const { recordId, fields, deletedRecordAccess } = change;
      if (deletedRecordAccess) {
        if (
          registration &&
          "permissions" in registration &&
          registration.property?.name === deletedRecordAccess.record.property &&
          registration.canonicalId(recordId) === recordId
        ) {
          const scope = await ctx.recordValueScope(
            registration.permissions.object,
            "read",
            deletedRecordAccess.record,
          );
          if (isInRecordScope(scope, deletedRecordAccess.subject)) readable.push(change);
        }
      } else {
        const hiddenOfRecord = hidden?.get(recordId);
        const onlyHidden =
          fields.length > 0 && fields.every((field) => hiddenOfRecord?.has(field) === true);
        if (isReadable(recordId) && !onlyHidden) readable.push(change);
      }
    }
  }
  return readable;
}
