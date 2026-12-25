import type { Tx } from "@getbroccoli/sdk/db";
import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { newRecordKey, registrationOf, type NewLinkedRecord } from "../domain";

/** The record type each link field of an import's type names. */
export type LinkTypes = ReadonlyMap<string, RecordType>;

/** Creates the new linked records an import's rows name, each through its own type. */
export interface LinkedRecordCreator {
  /** What each type's `check` refuses, by the record's `newRecordKey`; it writes nothing. */
  check(
    ctx: SecurityContext,
    linkTypes: LinkTypes,
    records: readonly NewLinkedRecord[],
  ): Promise<ReadonlyMap<string, Error>>;
  /** Creates the record inside `tx` and returns its id. */
  create(
    ctx: SecurityContext,
    tx: Tx,
    linkTypes: LinkTypes,
    record: NewLinkedRecord,
  ): Promise<string>;
}

export function createLinkedRecordCreator(registry: RecordTypeRegistry): LinkedRecordCreator {
  return {
    async check(ctx, linkTypes, records) {
      const refused = new Map<string, Error>();
      for (const [field, linked] of Map.groupBy(records, (record) => record.field)) {
        const { create, port } = registrationOf(registry, linkTypes.get(field)!)!;
        const refusals = await create!.check?.(
          ctx,
          linked.map((record) => valuesOf(port!.title, record)),
        );
        refusals?.forEach((refusal, index) => {
          if (refusal) refused.set(newRecordKey(linked[index]!), refusal);
        });
      }
      return refused;
    },
    create(ctx, tx, linkTypes, record) {
      const { create, port } = registrationOf(registry, linkTypes.get(record.field)!)!;
      return create!.run(ctx, tx, valuesOf(port!.title, record));
    },
  };
}

function valuesOf(titleField: string, { title, values }: NewLinkedRecord) {
  return { ...values, [titleField]: title };
}
