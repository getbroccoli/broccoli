import type { Tx } from "@getbroccoli/sdk/db";
import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { newRecordKey, registrationOf, type NewLinkedRecord } from "../domain";
import type { RecordCreateService } from "./recordCreateService";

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

export function createLinkedRecordCreator(
  registry: RecordTypeRegistry,
  creates: RecordCreateService,
): LinkedRecordCreator {
  return {
    async check(ctx, linkTypes, records) {
      const refused = new Map<string, Error>();
      for (const [field, linked] of Map.groupBy(records, (record) => record.field)) {
        const recordType = linkTypes.get(field)!;
        const refusals = await creates.check(
          ctx,
          recordType,
          linked.map((record) => valuesOf(recordType, record)),
        );
        refusals.forEach((refusal, index) => {
          if (refusal) refused.set(newRecordKey(linked[index]!), refusal);
        });
      }
      return refused;
    },
    async create(ctx, tx, linkTypes, record) {
      const recordType = linkTypes.get(record.field)!;
      const created = await creates.create(ctx, tx, {
        recordType,
        values: valuesOf(recordType, record),
      });
      return created.id;
    },
  };

  function valuesOf(recordType: RecordType, { title, values }: NewLinkedRecord) {
    return { ...values, [registrationOf(registry, recordType)!.port!.title]: title };
  }
}
