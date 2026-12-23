import { invalidInput } from "@getbroccoli/sdk";
import { mutationPayload } from "@getbroccoli/sdk/graphql";
import { parseRecordType } from "@getbroccoli/sdk/records";

import type { Resolvers, ResolversTypes } from "../../graphql";
import type { CommitFieldSave, RecordFieldSaveOfManyService, RecordPortService } from "../app";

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
