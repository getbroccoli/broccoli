import { ApplicationError, invalidInput, type Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import { mutationPayload } from "@getbroccoli/sdk/graphql";
import { parseRecordType, type Records } from "@getbroccoli/sdk/records";

import type { Resolvers, ResolversTypes } from "../../graphql";
import type { RecordPortService } from "../app";

/** What `RecordsMutations.saveField` needs: the save, its transaction, and the read of the record it returns. */
type SaveFieldResolver = NonNullable<Resolvers["RecordsMutations"]>["saveField"];

/** Saves one plain field of a module record, then returns the record as the caller may read it. */
export function saveFieldResolver({
  saveField,
  transact,
  port,
}: {
  saveField: Records["saveField"];
  transact: Transact;
  port: RecordPortService;
}): SaveFieldResolver {
  return (_parent, { input }, context) =>
    mutationPayload<ResolversTypes["RecordSaveFieldPayload"]>(async () => {
      const recordType = parseRecordType(input.recordType);
      if (!recordType) throw invalidInput([{ field: "recordType", code: "invalid" }]);
      await transact((tx) =>
        saveField(context.getActor(), tx, {
          recordType,
          recordId: input.recordId,
          field: input.field,
          value: input.valueJson,
        }),
      );
      const [record] = await port.readRecordsByIds(context.getActor(), recordType, [
        input.recordId,
      ]);
      return { record: record ?? null };
    }, ["INVALID_INPUT", "NOT_FOUND"]);
}

/** The most records one `saveFieldOfMany` saves, so a request stays one bounded run. */
const SAVE_FIELD_OF_MANY_MAX = 500;

/**
 * Saves one plain field on many records, each in its own transaction, so a record the caller may
 * not change is refused alone; returns the values before, for the records that saved.
 */
export function saveFieldOfManyResolver({
  saveField,
  transact,
  port,
  logger,
}: {
  saveField: Records["saveField"];
  transact: Transact;
  port: RecordPortService;
  logger: Logger;
}): SaveFieldOfManyResolver {
  return (_parent, { input }, context) =>
    mutationPayload<ResolversTypes["RecordSaveFieldOfManyPayload"]>(async () => {
      const recordType = parseRecordType(input.recordType);
      if (!recordType) throw invalidInput([{ field: "recordType", code: "invalid" }]);
      if (input.values.length > SAVE_FIELD_OF_MANY_MAX) {
        throw invalidInput([{ field: "values", code: "too_many" }]);
      }
      const { field } = input;
      const ctx = context.getActor();
      const ids = input.values.map(({ recordId }) => recordId);
      const before = new Map(
        (await port.readRecordsByIds(ctx, recordType, ids, [field])).map((row) => [
          row.id,
          row.values[field] ?? null,
        ]),
      );
      const { saved, refusedIds } = await saveEach(input.values, before, (recordId, value) =>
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
    }, ["INVALID_INPUT", "NOT_FOUND"]);
}

type SaveFieldOfManyResolver = NonNullable<Resolvers["RecordsMutations"]>["saveFieldOfMany"];

/** Saves each record on its own: a refusal leaves that record as it was, anything else stops the run. */
async function saveEach(
  values: readonly { recordId: string; valueJson?: unknown }[],
  before: ReadonlyMap<string, unknown>,
  save: (recordId: string, value: unknown) => Promise<void>,
) {
  const saved: { recordId: string; valueJson: unknown }[] = [];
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
