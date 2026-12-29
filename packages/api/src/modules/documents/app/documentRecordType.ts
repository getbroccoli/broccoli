import { parseUuid } from "@getbroccoli/sdk";
import { type Orm, sql } from "@getbroccoli/sdk/db";
import type { RecordProperty, RecordTypeRegistration } from "@getbroccoli/sdk/records";
import { isInRecordScope } from "@getbroccoli/sdk/security";

import { documentCategoryRepository, documentRepository, documents } from "../db";
import { COMPANY_DOCUMENT_SUBJECT } from "../domain";
import { documentSharing, findVisibilities } from "./documentSharing";

export const DOCUMENT_RECORD_TYPE = "document";

/**
 * The category property of documents: live categories from storage, whose sensitivity an admin
 * may change, and the category each existing document holds.
 */
export function documentProperty(orm: Orm): RecordProperty {
  const repository = documentCategoryRepository(orm);
  return {
    name: "category",
    loadValues: async (tx) =>
      (await (tx ? documentCategoryRepository(tx) : repository).findCategories()).map(
        ({ key, name, sensitive }) => ({
          value: key,
          label: name,
          sensitive,
        }),
      ),
    readRecords: async (ids, tx) => {
      const found = tx
        ? await documentRepository(tx).findByIds(ids, "update")
        : await documentRepository(orm).findByIds(ids);
      const visibilities = await findVisibilities(tx ?? orm, found);
      return new Map(
        found.map((record) => [
          record.id,
          {
            subject: record.employeeId ?? COMPANY_DOCUMENT_SUBJECT,
            value: record.category,
            record,
            sharing: visibilities.get(record.id),
          },
        ]),
      );
    },
    expression: sql`${documents.category}`,
    sharing: documentSharing(orm),
  };
}

/** A document as a record type: its subject is the employee or the company, and its category is its property. */
export function documentRecordType(orm: Orm): RecordTypeRegistration {
  return {
    graphqlType: "Document",
    canonicalId: parseUuid,
    loadRecords: async (ids) => {
      const documents = await documentRepository(orm).findByIds(ids);
      return new Map(documents.map((document) => [document.id, document]));
    },
    subjectsOf: async (ids, tx) =>
      new Map(
        (await documentRepository(tx ?? orm).findByIds(ids)).map(({ id, employeeId }) => [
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
    // Only a company document keeps history here; its folders read as an employee document's do.
    hiddenFields: async (ctx, recordIds) => {
      const changesDocuments = await ctx.recordScope("document", "update");
      const hidden = new Set(
        isInRecordScope(changesDocuments, COMPANY_DOCUMENT_SUBJECT) ? [] : ["documentFolder"],
      );
      return new Map(recordIds.map((id) => [id, hidden]));
    },
    labels: true,
  };
}
