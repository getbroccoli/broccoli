import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import { mutationPayload } from "@getbroccoli/sdk/graphql";
import {
  type CreatedRecord,
  type LabelColour,
  parseRecordType,
  type RecordCreation,
  type RecordType,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { isPlainObject } from "../../../utils";
import type { Resolvers, ResolversTypes } from "../../graphql";
import type {
  CommitFieldSave,
  RecordColourService,
  RecordFieldSaveOfManyService,
  RecordPortService,
  RecordRow,
} from "../app";

/** Creates one record in a transaction of its own, then returns it as the caller may read it. */
export function createRecordResolver({
  createRecord,
  port,
}: {
  createRecord: CreateRecord;
  port: RecordPortService;
}): CreateResolver {
  return (_parent, { input }, context) =>
    mutationPayload<ResolversTypes["RecordCreatePayload"]>(async () => {
      const ctx = context.getActor();
      const recordType = parseRecordType(input.recordType);
      if (!recordType) throw invalidInput([{ field: "recordType", code: "invalid" }]);
      if (!isPlainObject(input.valuesJson)) {
        throw invalidInput([{ field: "valuesJson", code: "invalid" }]);
      }
      const { id } = await createRecord(ctx, { recordType, values: input.valuesJson });
      return { record: await readCreated(port, ctx, recordType, id) };
    }, ["NOT_FOUND", "CONFLICT", "INVALID_INPUT"]);
}

type CreateResolver = NonNullable<Resolvers["RecordsMutations"]>["create"];

/** Creates a record and commits it. */
export type CreateRecord = (ctx: SecurityContext, record: RecordCreation) => Promise<CreatedRecord>;

/** What `RecordsMutations.saveField` needs: the save and the read of the record it returns. */
type SaveFieldResolver = NonNullable<Resolvers["RecordsMutations"]>["saveField"];

/** Saves one plain field of a module record, then returns the record as the caller may read it. */
export function saveFieldResolver({
  commitFieldSave,
  port,
}: {
  commitFieldSave: CommitFieldSave;
  port: RecordPortService;
}): SaveFieldResolver {
  return (_parent, { input }, context) =>
    mutationPayload<ResolversTypes["RecordSaveFieldPayload"]>(async () => {
      const recordType = parseRecordType(input.recordType);
      if (!recordType) throw invalidInput([{ field: "recordType", code: "invalid" }]);
      await commitFieldSave(context.getActor(), {
        recordType,
        recordId: input.recordId,
        field: input.field,
        value: input.valueJson,
      });
      const [record] = await port.readRecordsByIds(context.getActor(), recordType, [
        input.recordId,
      ]);
      return { record: record ?? null };
    }, ["INVALID_INPUT", "NOT_FOUND"]);
}

/** Gives a record a colour or takes it away, then returns the record as the caller may read it. */
export function setColourResolver({
  colours,
  port,
}: {
  colours: RecordColourService;
  port: RecordPortService;
}): SetColourResolver {
  return (_parent, { input }, context) =>
    mutationPayload<ResolversTypes["RecordSetColourPayload"]>(async () => {
      const ctx = context.getActor();
      const recordType = parseRecordType(input.recordType);
      if (!recordType) throw invalidInput([{ field: "recordType", code: "invalid" }]);
      const { recordId } = input;
      const colour = (input.colour?.toLowerCase() as LabelColour | undefined) ?? null;
      await colours.setColour(ctx, { recordType, recordId, colour });
      const [record] = await port.readRecordsByIds(ctx, recordType, [recordId]);
      return { record: record ?? null };
    }, ["INVALID_INPUT", "NOT_FOUND"]);
}

type SetColourResolver = NonNullable<Resolvers["RecordsMutations"]>["setColour"];

/** Saves one plain field on many records; each record is saved or refused on its own. */
export function saveFieldOfManyResolver(
  fieldSavesOfMany: RecordFieldSaveOfManyService,
): SaveFieldOfManyResolver {
  return (_parent, { input }, context) =>
    mutationPayload<ResolversTypes["RecordSaveFieldOfManyPayload"]>(async () => {
      const recordType = parseRecordType(input.recordType);
      if (!recordType) throw invalidInput([{ field: "recordType", code: "invalid" }]);
      return fieldSavesOfMany.saveFieldOfMany(context.getActor(), {
        recordType,
        field: input.field,
        values: input.values,
      });
    }, ["INVALID_INPUT", "NOT_FOUND"]);
}

type SaveFieldOfManyResolver = NonNullable<Resolvers["RecordsMutations"]>["saveFieldOfMany"];

/** The new record, or null for someone who may add records of the type but read none: it is saved. */
async function readCreated(
  port: RecordPortService,
  ctx: SecurityContext,
  recordType: RecordType,
  id: string,
): Promise<RecordRow | null> {
  try {
    const [record] = await port.readRecordsByIds(ctx, recordType, [id]);
    return record ?? null;
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "FORBIDDEN") return null;
    throw error;
  }
}
