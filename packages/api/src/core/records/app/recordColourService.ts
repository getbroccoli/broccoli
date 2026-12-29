import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { LabelColour, RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { recordColourRepository } from "../db";
import { registrationOf } from "../domain";
import { canRead, RECORD_NOT_FOUND } from "./recordAttachmentRights";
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
  /** Whether the caller may set each of these records' colour, by record id, as for its labels. */
  readMaySet: (
    ctx: SecurityContext,
    recordType: RecordType,
    recordIds: readonly string[],
  ) => Promise<Map<string, boolean>>;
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
  const requireChangeable = async (
    ctx: SecurityContext,
    recordType: RecordType,
    recordId: string | null | undefined,
  ) => {
    requireAgentWriteScope(ctx);
    const registration = coloured(recordType);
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
    return recordId;
  };
  return {
    readColours: async (_ctx, recordType, recordIds) =>
      coloured(recordType) ? recordColourRepository(orm).find(recordType, recordIds) : new Map(),
    readMaySet: async (ctx, recordType, recordIds) =>
      coloured(recordType) ? reader.readMayUpdate(ctx, recordType, recordIds) : new Map(),
    setColour: async (ctx, { recordType, recordId: askedId, colour }) => {
      const recordId = coloured(recordType)?.canonicalId(askedId);
      try {
        const changeable = await requireChangeable(ctx, recordType, recordId);
        const change = { recordType, recordId: changeable, colour };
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
  await (colour
    ? colours.save(recordType, recordId, colour)
    : colours.delete(recordType, recordId));
  await createRecordHistoryService().appendEdits(ctx, tx, recordType, "UPDATED", [
    { recordId, changes: [{ field: COLOUR_FIELD, oldValue: previous, newValue: colour }] },
  ]);
  return true;
}

/** The history field a record's colour changes; not `colour`, which a module's own field may be. */
const COLOUR_FIELD = "recordColour";
