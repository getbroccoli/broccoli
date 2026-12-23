import DataLoader from "dataloader";
import { mutationPayload, toEnum } from "@getbroccoli/sdk/graphql";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Employee, Employees } from "@getbroccoli/sdk/employees";
import type { Label, Records } from "@getbroccoli/sdk/records";

import { opensInline } from "../../../core/files";
import { perRequest, type Resolvers, type ResolversTypes } from "../../../core/graphql";
import { createRecordHistoryReaderService } from "../../../core/records";
import {
  documentRecordType,
  type DocumentCategoryService,
  type DocumentFolderService,
  type DocumentService,
  type DocumentVisibilityService,
  type FirstDocumentCategoriesService,
} from "../app";
import { documentUrl } from "../http";
import { documentCategoryResolvers } from "./categoryResolvers";
import { documentFolderResolvers } from "./folderResolvers";
import { documentVisibilityResolvers } from "./visibilityResolvers";

const EXPECTED_ERRORS = ["INVALID_INPUT", "NOT_FOUND"] as const;

export function createResolvers(
  services: {
    documents: DocumentService;
    categories: DocumentCategoryService;
    folders: DocumentFolderService;
    visibility: DocumentVisibilityService;
    firstCategories: FirstDocumentCategoriesService;
  },
  {
    orm,
    employees,
    records,
  }: { orm: Orm; employees: Employees; records: Pick<Records, "listLabels"> },
): Resolvers {
  const { documents, categories: categoryService } = services;
  const categorySettings = documentCategoryResolvers(categoryService);
  const folderResolvers = documentFolderResolvers(services.folders);
  const visibility = documentVisibilityResolvers(services.visibility, services.firstCategories);
  const history = createRecordHistoryReaderService(orm, {
    document: documentRecordType(orm),
  });
  const { categories, listed, people, labels } = requestReads(documents, { employees, records });
  return {
    Query: {
      ...visibility.Query,
      documentList: async (_parent, _args, context) => ((await listed(context)) ? {} : null),
      companyDocuments: (_parent, _args, context) =>
        documents.listCompanyDocuments(context.getActor()),
      ...categorySettings.Query,
    },
    DocumentList: {
      categories: async (_parent, _args, context) => (await listed(context)) ?? [],
      documents: (_parent, { first, after, filter }, context) =>
        documents.list(context.getActor(), {
          first: first ?? undefined,
          after,
          filter: filter ?? undefined,
        }),
      people: (_parent, { first, after, search }, context) =>
        documents.listPeople(context.getActor(), { first: first ?? undefined, after, search }),
    },
    DocumentPerson: {
      employee: ({ employeeId }, _args, context) => people(context).load(employeeId),
    },
    DocumentFolder: folderResolvers.DocumentFolder,
    Mutation: {
      documents: () => ({}),
    },
    DocumentSetup: visibility.DocumentSetup,
    EmployeeDocumentCategory: visibility.EmployeeDocumentCategory,
    DocumentsMutation: {
      ...visibility.DocumentsMutation,
      renameDocument: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["RenameDocumentPayload"]>(
          async () => ({ document: await documents.rename(context.getActor(), input) }),
          EXPECTED_ERRORS,
        ),
      moveDocument: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["MoveDocumentPayload"]>(
          async () => ({
            document: await documents.move(context.getActor(), {
              id: input.id,
              category: input.category,
              folderId: input.folderId ?? null,
            }),
          }),
          EXPECTED_ERRORS,
        ),
      deleteDocument: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DeleteDocumentPayload"]>(
          async () => ({ deletedDocumentId: await documents.delete(context.getActor(), input.id) }),
          EXPECTED_ERRORS,
        ),
      ...folderResolvers.DocumentsMutation,
      ...categorySettings.DocumentsMutation,
    },
    DocumentCategorySetting: categorySettings.DocumentCategorySetting,
    Employee: {
      documents: ({ id }, _args, context) => documents.listFor(context.getActor(), id),
    },
    Document: {
      ...visibility.Document,
      labels: async ({ id }, _args, context) =>
        (await labels(context).load(id)).map((label) => ({
          ...label,
          colour: toEnum(label.colour),
        })),
      category: async ({ category }, _args, context) =>
        (await categories(context)).get(category) ?? {
          key: category,
          name: category,
          sensitive: false,
          visibility: null,
          general: false,
        },
      opensInline: ({ mimeType }) => opensInline(mimeType),
      url: ({ id }) => documentUrl(id),
      employee: ({ employeeId }, _args, context) =>
        employeeId ? people(context).load(employeeId) : null,
      addedBy: ({ addedByEmployeeId }, _args, context) =>
        addedByEmployeeId ? people(context).load(addedByEmployeeId) : null,
      history: ({ id }, { first, after }, context) =>
        history.readHistory(context.getActor(), "document", id, {
          first: first ?? undefined,
          after,
        }),
    },
  };
}

/** What several fields of one request need, each read once. */
function requestReads(
  documents: DocumentService,
  { employees, records }: { employees: Employees; records: Pick<Records, "listLabels"> },
) {
  // The names of the document categories a document may name, both kinds; one read per request.
  const categories = perRequest(() =>
    documents
      .listAllCategories()
      .then((found) => new Map(found.map((category) => [category.key, category]))),
  );
  // The categories and documents the caller reaches beyond their own; one read per request.
  const listed = perRequest((context) => documents.listCategories(context.getActor()));
  // The people a document is about or was added by, among those the caller may read; one read per request.
  const people = perRequest(
    (context) =>
      new DataLoader<string, Employee | null>(async (employeeIds) => {
        const found = await employees.read(context.getActor(), employeeIds);
        return employeeIds.map((id) => found.get(id) ?? null);
      }),
  );
  // The labels of the documents on a page; one read per request.
  const labels = perRequest(
    (context) =>
      new DataLoader<string, Label[]>(async (documentIds) => {
        const found = await records.listLabels(context.getActor(), "document", documentIds);
        return documentIds.map((id) => found.get(id) ?? []);
      }),
  );
  return { categories, listed, people, labels };
}
