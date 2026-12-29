import { ApplicationError, type ApplicationErrorCode, type Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { LabelColour, RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { recordColourRepository } from "../db";
import { registrationOf } from "../domain";
import { canChange, canRead, RECORD_NOT_FOUND } from "./recordAttachmentRights";
import { createRecordHistoryReaderService } from "./recordHistoryReaderService";
import { createRecordHistoryService } from "./recordHistoryService";

/** The colour people give a record, of the types that turn colours on. */
export interface RecordColourService {
  /** The colours of these records, by record id, for a caller already allowed to read them. */
  readColours: (
    ctx: SecurityContext,
    recordType: RecordType,
    recordIds: readonly string[],
  ) => Promise<Map<string, LabelColour>>;
  /** Gives the record this colour, or none for null; the caller must be able to change the record. */
  setColour: (ctx: SecurityContext, change: RecordColourChange) => Promise<void>;
}

export interface RecordColourChange {
  recordType: RecordType;
  recordId: string;
  colour: LabelColour | null;
}

export function createRecordColourService({
  orm,
  registry,
  transact,
  logger,
}: {
  orm: Orm;
  registry: RecordTypeRegistry;
  transact: Transact;
  logger: Logger;
}): RecordColourService {
  const reader = createRecordHistoryReaderService(orm, registry);
  const history = createRecordHistoryService();
  const refuse = (code: ApplicationErrorCode, message: string, recordType: RecordType) => {
    logger.warn({ code, recordType }, "Record colour refused");
    return new ApplicationError(code, message);
  };
  const requireChangeable = async (
    ctx: SecurityContext,
    { recordType, recordId: askedId }: RecordColourChange,
  ) => {
    requireAgentWriteScope(ctx);
    const registration = registrationOf(registry, recordType);
    const recordId = registration?.colour ? registration.canonicalId(askedId) : null;
    if (
      !recordId ||
      !(await registration!.loadRecords([recordId])).has(recordId) ||
      !(await canRead(ctx, reader, recordType, recordId))
    ) {
      throw refuse("NOT_FOUND", RECORD_NOT_FOUND, recordType);
    }
    if (!(await canChange(ctx, reader, recordType, recordId))) {
      throw refuse("FORBIDDEN", "You cannot change the colour of this record.", recordType);
    }
    return recordId;
  };
  return {
    readColours: async (_ctx, recordType, recordIds) =>
      registrationOf(registry, recordType)?.colour
        ? recordColourRepository(orm).find(recordType, recordIds)
        : new Map(),
    setColour: async (ctx, change) => {
      const { recordType, colour } = change;
      const recordId = await requireChangeable(ctx, change);
      await transact(async (tx) => {
        const colours = recordColourRepository(tx);
        const previous = (await colours.find(recordType, [recordId])).get(recordId) ?? null;
        await (colour
          ? colours.save(recordType, recordId, colour)
          : colours.delete(recordType, recordId));
        await history.appendEdits(ctx, tx, recordType, "UPDATED", [
          { recordId, changes: [{ field: COLOUR_FIELD, oldValue: previous, newValue: colour }] },
        ]);
      });
      logger.info({ recordType, recordId }, "Record colour set");
    },
  };
}

/** The history field a record's colour changes; not `colour`, which a module's own field may be. */
const COLOUR_FIELD = "recordColour";
