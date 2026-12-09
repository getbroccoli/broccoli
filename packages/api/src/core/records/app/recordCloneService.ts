import { invalidInput } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { registrationOf } from "../domain";
import { createRecordHistoryReaderService, type LoadedRecord } from "./recordHistoryReaderService";

/** Starts a new record from an existing one, for the record types whose module can clone them. */
export interface RecordCloneService {
  /** The new record; refuses a type that cannot be cloned as invalid input on `recordType`. */
  cloneRecord: (
    ctx: SecurityContext,
    input: { recordType: RecordType; id: string; name: string },
  ) => Promise<LoadedRecord>;
}

export function createRecordCloneService({
  orm,
  transact,
  logger,
  registry,
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  registry: RecordTypeRegistry;
}): RecordCloneService {
  const reader = createRecordHistoryReaderService(orm, registry);
  return {
    async cloneRecord(ctx, { recordType, id, name }) {
      const clone = registrationOf(registry, recordType)?.clone;
      if (!clone) {
        throw invalidInput([{ field: "recordType", code: "not_cloneable" }]);
      }
      const cloneId = await transact((tx) => clone(ctx, tx, { id, name }));
      logger.info({ recordType, sourceId: id, cloneId }, "Cloned a record");
      return (await reader.readRecords(ctx, recordType, [cloneId])).get(cloneId)!;
    },
  };
}
