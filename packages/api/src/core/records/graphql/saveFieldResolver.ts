import { invalidInput } from "@getbroccoli/sdk";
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
          value: parseValueJson(input.valueJson),
        }),
      );
      const [record] = await port.readRecordsByIds(context.getActor(), recordType, [
        input.recordId,
      ]);
      return { record: record ?? null };
    }, ["INVALID_INPUT", "NOT_FOUND"]);
}

/** A value a client encoded as JSON text; any other JSON value is the value itself. */
function parseValueJson(valueJson: unknown): unknown {
  if (typeof valueJson !== "string") return valueJson;
  try {
    return JSON.parse(valueJson);
  } catch {
    throw invalidInput([{ field: "valueJson", code: "invalid" }]);
  }
}
