import { parseUuid } from "@getbroccoli/sdk";
import { type Orm, sql } from "@getbroccoli/sdk/db";
import type { RecordProperty, RecordTypeRegistration } from "@getbroccoli/sdk/records";

import { documentRepository, documents } from "../db";
import { COMPANY_DOCUMENT_SUBJECT } from "../domain";

/**
 * The category property of documents: live categories from storage, whose sensitivity an admin
 * may change, and the category each existing document holds.
 */
export function documentProperty(orm: Orm): RecordProperty {
  const repository = documentRepository(orm);
  return {
    name: "category",
    loadValues: async (tx) =>
      (await (tx ? documentRepository(tx) : repository).findCategories()).map(
        ({ key, name, sensitive }) => ({
          value: key,
          label: name,
          sensitive,
        }),
      ),
    readRecords: async (ids, tx) => {
      const found = tx
        ? await documentRepository(tx).findByIds(ids, "update")
        : await repository.findByIds(ids);
      return new Map(
        found.map((record) => [
          record.id,
          {
            subject: record.employeeId ?? COMPANY_DOCUMENT_SUBJECT,
            value: record.category,
            record,
          },
        ]),
      );
    },
    expression: sql`${documents.category}`,
  };
}

/** A document as a record type: its subject is the employee or the company, and its category is its property. Only its name and category change. */
export function documentRecordType(orm: Orm): RecordTypeRegistration {
  return {
    graphqlType: "Document",
    canonicalId: parseUuid,
    loadRecords: async (ids) => {
      const documents = await documentRepository(orm).findByIds(ids);
      return new Map(documents.map((document) => [document.id, document]));
    },
    subjectsOf: async (ids) =>
      new Map(
        (await documentRepository(orm).findByIds(ids)).map(({ id, employeeId }) => [
          id,
          employeeId ?? COMPANY_DOCUMENT_SUBJECT,
        ]),
      ),
    permissions: {
      object: "document",
      editableFields: ["name", "category"],
      updateFieldsByAction: true,
    },
    property: documentProperty(orm),
  };
}
