import DataLoader from "dataloader";
import { mutationPayload } from "@getbroccoli/sdk/graphql";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Employee, Employees } from "@getbroccoli/sdk/employees";

import { opensInline } from "../../../core/files";
import { perRequest, type Resolvers, type ResolversTypes } from "../../../core/graphql";
import { createRecordHistoryReaderService } from "../../../core/records";
import {
  documentRecordType,
  type DocumentCategoryService,
  type DocumentFolderService,
  type DocumentService,
} from "../app";
import { documentUrl } from "../http";
import { documentCategoryResolvers } from "./categoryResolvers";

const EXPECTED_ERRORS = ["INVALID_INPUT", "NOT_FOUND"] as const;
const FOLDER_ERRORS = ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"] as const;
/** The folder fields a caller who may update it changes, named as the inputs name them. */
const FOLDER_FIELDS = ["name", "parentId"];

export function createResolvers(
  services: {
    documents: DocumentService;
    categories: DocumentCategoryService;
    folders: DocumentFolderService;
  },
  orm: Orm,
  employees: Employees,
): Resolvers {
  const { documents, categories: categoryService, folders } = services;
  const categorySettings = documentCategoryResolvers(categoryService);
  const history = createRecordHistoryReaderService(orm, {
    document: documentRecordType(orm),
  });
  // The names of the document categories a document may name, both kinds; one read per request.
  const categories = perRequest(() =>
    documents
      .listAllCategories()
      .then((found) => new Map(found.map((category) => [category.key, category]))),
  );
  // The categories and documents the caller reaches beyond their own; one read per request.
  const listed = perRequest((context) => documents.listCategories(context.getActor()));
  // What the caller may do to folders; their grants read once per request.
  const folderAccess = perRequest((context) => folders.accessOf(context.getActor()));
  // The people a document is about or was added by, among those the caller may read; one read per request.
  const people = perRequest(
    (context) =>
      new DataLoader<string, Employee | null>(async (employeeIds) => {
        const found = await employees.read(context.getActor(), employeeIds);
        return employeeIds.map((id) => found.get(id) ?? null);
      }),
  );
  return {
    Query: {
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
    DocumentFolder: {
      access: async (folder, _args, context) => {
        const { canUpdate, canDelete } = (await folderAccess(context))(folder);
        return { canUpdate, canDelete, editableFields: canUpdate ? FOLDER_FIELDS : [] };
      },
    },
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
      createDocumentFolder: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DocumentFolderPayload"]>(
          async () => ({
            folder: await folders.create(context.getActor(), {
              employeeId: input.employeeId ?? null,
              category: input.category,
              parentId: input.parentId ?? null,
              name: input.name,
            }),
          }),
          FOLDER_ERRORS,
        ),
      renameDocumentFolder: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DocumentFolderPayload"]>(
          async () => ({ folder: await folders.rename(context.getActor(), input) }),
          FOLDER_ERRORS,
        ),
      moveDocumentFolder: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DocumentFolderPayload"]>(
          async () => ({
            folder: await folders.move(context.getActor(), {
              id: input.id,
              parentId: input.parentId ?? null,
            }),
          }),
          FOLDER_ERRORS,
        ),
      deleteDocumentFolder: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DeleteDocumentFolderPayload"]>(
          async () => ({ deletedFolderId: await folders.delete(context.getActor(), input.id) }),
          FOLDER_ERRORS,
        ),
      ...categorySettings.DocumentsMutation,
    },
    DocumentCategorySetting: categorySettings.DocumentCategorySetting,
    Employee: {
      documents: ({ id }, _args, context) => documents.listFor(context.getActor(), id),
    },
    Document: {
      category: async ({ category }, _args, context) =>
        (await categories(context)).get(category) ?? {
          key: category,
          name: category,
          sensitive: false,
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
