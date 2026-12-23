import { mutationPayload } from "@getbroccoli/sdk/graphql";

import { perRequest, type Resolvers, type ResolversTypes } from "../../../core/graphql";
import type { DocumentFolderService } from "../app";

const FOLDER_ERRORS = ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"] as const;
/** The folder fields a caller who may update it changes, named as the inputs name them. */
const FOLDER_FIELDS = ["name", "parentId"];

/** What a caller may do to folders, and the mutations that change them. */
export function documentFolderResolvers(folders: DocumentFolderService) {
  // What the caller may do to folders; their grants read once per request.
  const folderAccess = perRequest((context) => folders.accessOf(context.getActor()));
  return {
    DocumentFolder: {
      access: async (folder, _args, context) => {
        const { canUpdate, canDelete } = (await folderAccess(context))(folder);
        return { canUpdate, canDelete, editableFields: canUpdate ? FOLDER_FIELDS : [] };
      },
    },
    DocumentsMutation: {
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
    },
  } satisfies Resolvers;
}
