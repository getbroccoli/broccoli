import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { LabelColour, RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { recordColourRepository } from "../db";
import { readableAmong, registrationOf } from "../domain";
import { canRead, RECORD_NOT_FOUND } from "./recordAttachmentRights";
import { createRecordHistoryReaderService } from "./recordHistoryReaderService";
import { createRecordHistoryService } from "./recordHistoryService";

/** The colour people give a record, of the types that turn colours on. */
export interface RecordColourService {
  /** The colours of records the caller may read, by record id. */
  readColours: (
    ctx: SecurityContext,
    recordType: RecordType,
    recordIds: readonly string[],
  ) => Promise<Map<string, LabelColour>>;
  /** Gives the record this colour, or none for null; the caller must be able to update the record. */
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
  const coloured = (recordType: RecordType) => {
    const registration = registrationOf(registry, recordType);
    return registration?.colour ? registration : undefined;
  };
  return {
    readColours: async (ctx, recordType, recordIds) => {
      const registration = coloured(recordType);
      if (!registration) return new Map();
      const colours = await recordColourRepository(orm).find(recordType, recordIds);
      if (!colours.size) return colours;
      const readable = await readableAmong(ctx, registration, [...colours.keys()]);
      return new Map([...colours].filter(([id]) => readable(id)));
    },
    setColour: async (ctx, { recordType, recordId: askedId, colour }) => {
      const registration = coloured(recordType);
      const recordId = registration?.canonicalId(askedId);
      try {
        requireAgentWriteScope(ctx);
        if (
          !registration ||
          !recordId ||
          !(await registration.loadRecords([recordId])).has(recordId) ||
          !(await canRead(ctx, reader, recordType, recordId))
        ) {
          throw new ApplicationError("NOT_FOUND", RECORD_NOT_FOUND);
        }
        if (!(await reader.readMayUpdate(ctx, recordType, [recordId])).get(recordId)) {
          throw new ApplicationError("FORBIDDEN", "You cannot change the colour of this record.");
        }
        const change = { recordType, recordId, colour };
        const changed = await transact((tx) => replaceColour(ctx, tx, change));
        if (changed) logger.info({ recordType, recordId }, "Record colour set");
      } catch (error) {
        if (error instanceof ApplicationError) {
          logger.warn({ code: error.code, recordType, recordId }, "Record colour refused");
        } else {
          logger.error({ recordType, recordId }, "Record colour failed");
        }
        throw error;
      }
    },
  };
}

/** Saves the colour and its history line; false when the record already has that colour. */
async function replaceColour(
  ctx: SecurityContext,
  tx: Tx,
  { recordType, recordId, colour }: RecordColourChange,
): Promise<boolean> {
  const colours = recordColourRepository(tx);
  const previous = (await colours.find(recordType, [recordId])).get(recordId) ?? null;
  if (previous === colour) return false;
  if (colour) await colours.save(recordType, recordId, colour);
  else await colours.delete(recordType, recordId);
  await createRecordHistoryService().appendEdits(ctx, tx, recordType, "UPDATED", [
    { recordId, changes: [{ field: COLOUR_FIELD, oldValue: previous, newValue: colour }] },
  ]);
  return true;
}

/** The history field a record's colour changes; not `colour`, which a module's own field may be. */
const COLOUR_FIELD = "recordColour";
