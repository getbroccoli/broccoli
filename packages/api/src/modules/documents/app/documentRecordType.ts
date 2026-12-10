import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";

import { documentRepository } from "../db";

/**
 * A document as a record type: history keeps its id, its subject is the employee it is about, and
 * only its name and category change. A document about nobody is public, as a company document is.
 */
export function documentRecordType(orm: Orm): RecordTypeRegistration {
  return {
    graphqlType: "Document",
    canonicalId: parseUuid,
    subjectsOf: async (ids) => {
      const documents = await documentRepository(orm).findByIds(ids);
      return new Map(documents.map(({ id, employeeId }) => [id, employeeId ?? "public"]));
    },
    loadRecords: async (ids) => {
      const documents = await documentRepository(orm).findByIds(ids);
      return new Map(documents.map((document) => [document.id, document]));
    },
    permissions: { object: "document", editableFields: ["name", "category"] },
  };
}
