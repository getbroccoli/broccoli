import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";

import { documentRepository } from "../db";
import type { DocumentAccess } from "./documentAccess";

/**
 * A document as a record type: history keeps its id, and who reads or changes it follows the
 * document category and the employee it is about, never its subject alone. Only its name and
 * category change.
 */
export function documentRecordType(orm: Orm, access: DocumentAccess): RecordTypeRegistration {
  return {
    graphqlType: "Document",
    canonicalId: parseUuid,
    loadRecords: async (ids) => {
      const documents = await documentRepository(orm).findByIds(ids);
      return new Map(documents.map((document) => [document.id, document]));
    },
    readableIds: (ctx, ids) => access.readableIds(ctx, ids),
    editableIds: (ctx, ids) => access.editableIds(ctx, ids),
    deletableIds: (ctx, ids) => access.deletableIds(ctx, ids),
    editableFields: ["name", "category"],
  };
}
