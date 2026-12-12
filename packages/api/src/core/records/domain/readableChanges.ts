import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { readableAmong } from "./readableAmong";
import { registrationOf } from "./registrationOf";

interface Change {
  recordType: RecordType;
  recordId: string;
  fields: readonly string[];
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
    const ids = [...new Set(ofType.map(({ recordId }) => recordId))];
    const registration = registrationOf(registry, type);
    const isReadable = await readableAmong(ctx, registration, ids);
    const hidden = await registration?.hiddenFields?.(ctx, ids);
    readable.push(
      ...ofType.filter(({ recordId, fields }) => {
        const hiddenOfRecord = hidden?.get(recordId);
        const onlyHidden =
          fields.length > 0 && fields.every((field) => hiddenOfRecord?.has(field) === true);
        return isReadable(recordId) && !onlyHidden;
      }),
    );
  }
  return readable;
}
