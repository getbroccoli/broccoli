import { ApplicationError, invalidInput, type Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import type { Records, RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { RecordPortService } from "./recordPortService";

/** Saves one plain field on many records, as a bulk bar sets it on every checked row. */
export interface RecordFieldSaveOfManyService {
  /**
   * Saves each record in its own transaction, so a record the caller may not change is refused
   * alone; returns the values before, for the records that saved, to put back.
   */
  saveFieldOfMany: (
    ctx: SecurityContext,
    change: { recordType: RecordType; field: string; values: readonly RecordFieldValue[] },
  ) => Promise<{ saved: RecordFieldValue[]; refusedIds: string[] }>;
}

/** One record's value of the field. */
type RecordFieldValue = { recordId: string; valueJson?: unknown };

export function createRecordFieldSaveOfManyService({
  saveField,
  transact,
  port,
  logger,
}: {
  saveField: Records["saveField"];
  transact: Transact;
  port: RecordPortService;
  logger: Logger;
}): RecordFieldSaveOfManyService {
  return {
    async saveFieldOfMany(ctx, { recordType, field, values }) {
      if (values.length > SAVE_FIELD_OF_MANY_MAX) {
        throw invalidInput([{ field: "values", code: "too_many" }]);
      }
      const ids = values.map(({ recordId }) => recordId);
      const before = new Map(
        (await port.readRecordsByIds(ctx, recordType, ids, [field])).map((row) => [
          row.id,
          row.values[field] ?? null,
        ]),
      );
      const { saved, refusedIds } = await saveEach(values, before, (recordId, value) =>
        transact((tx) => saveField(ctx, tx, { recordType, recordId, field, value })),
      );
      logger.info(
        {
          recordType,
          field,
          requested: ids.length,
          saved: saved.length,
          refused: refusedIds.length,
          outcome: "committed",
        },
        "Record field saved on many records",
      );
      return { saved, refusedIds };
    },
  };
}

/** The most records one `saveFieldOfMany` saves, so a request stays one bounded run. */
const SAVE_FIELD_OF_MANY_MAX = 500;

/** Saves each record on its own: a refusal leaves that record as it was, anything else stops the run. */
async function saveEach(
  values: readonly RecordFieldValue[],
  before: ReadonlyMap<string, unknown>,
  save: (recordId: string, value: unknown) => Promise<void>,
) {
  const saved: RecordFieldValue[] = [];
  const refusedIds: string[] = [];
  for (const { recordId, valueJson } of values) {
    try {
      await save(recordId, valueJson);
      saved.push({ recordId, valueJson: before.get(recordId) ?? null });
    } catch (error) {
      if (!(error instanceof ApplicationError)) throw error;
      refusedIds.push(recordId);
    }
  }
  return { saved, refusedIds };
}
