import DataLoader from "dataloader";
import { mutationPayload } from "@getbroccoli/sdk/graphql";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Employee, Employees } from "@getbroccoli/sdk/employees";

import { perRequest, type Resolvers, type ResolversTypes } from "../../../core/graphql";
import { createRecordHistoryReaderService } from "../../../core/records";
import { documentRecordType, type DocumentAccess, type DocumentService } from "../app";
import { opensInline } from "../domain";
import { documentUrl } from "../http";

const EXPECTED_ERRORS = ["INVALID_INPUT", "NOT_FOUND"] as const;

export function createResolvers(
  documents: DocumentService,
  orm: Orm,
  employees: Employees,
  access: DocumentAccess,
): Resolvers {
  const history = createRecordHistoryReaderService(orm, {
    document: documentRecordType(orm, access),
  });
  // The names of the employee categories a document may name; one read per request.
  const categories = perRequest(() =>
    documents
      .listEmployeeCategories()
      .then((found) => new Map(found.map((category) => [category.key, category]))),
  );
  // Who added each document, among the people the caller may read; one read per request.
  const addedBy = perRequest(
    (context) =>
      new DataLoader<string, Employee | null>(async (employeeIds) => {
        const people = await employees.read(context.getActor(), employeeIds);
        return employeeIds.map((id) => people.get(id) ?? null);
      }),
  );
  return {
    Mutation: {
      documents: () => ({}),
    },
    DocumentsMutation: {
      renameDocument: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["RenameDocumentPayload"]>(
          async () => ({ document: await documents.rename(context.getActor(), input) }),
          EXPECTED_ERRORS,
        ),
      moveDocument: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["MoveDocumentPayload"]>(
          async () => ({ document: await documents.move(context.getActor(), input) }),
          EXPECTED_ERRORS,
        ),
      deleteDocument: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DeleteDocumentPayload"]>(
          async () => ({ deletedDocumentId: await documents.delete(context.getActor(), input.id) }),
          EXPECTED_ERRORS,
        ),
    },
    Employee: {
      documents: ({ id }, _args, context) => documents.listFor(context.getActor(), id),
    },
    Document: {
      category: async ({ category }, _args, context) =>
        (await categories(context)).get(category) ?? { key: category, name: category },
      opensInline: ({ mimeType }) => opensInline(mimeType),
      url: ({ id }) => documentUrl(id),
      addedBy: ({ addedByEmployeeId }, _args, context) =>
        addedByEmployeeId ? addedBy(context).load(addedByEmployeeId) : null,
      history: ({ id }, { first, after }, context) =>
        history.readHistory(context.getActor(), "document", id, {
          first: first ?? undefined,
          after,
        }),
    },
  };
}
