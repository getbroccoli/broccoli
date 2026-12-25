import { mutationPayload, toEnum } from "@getbroccoli/sdk/graphql";

import type { Resolvers, ResolversTypes } from "../../../core/graphql";
import type { DocumentCategoryService } from "../app";

const CREATE_ERRORS = ["CONFLICT", "INVALID_INPUT"] as const;
const RENAME_ERRORS = ["INVALID_INPUT", "NOT_FOUND"] as const;
const REORDER_ERRORS = ["CONFLICT"] as const;
const SENSITIVE_ERRORS = ["CONFLICT", "NOT_FOUND"] as const;
const VISIBILITY_ERRORS = ["INVALID_INPUT", "NOT_FOUND"] as const;
const DELETE_ERRORS = ["CONFLICT", "NOT_FOUND"] as const;

/** Settings → Documents: the categories, who reaches them, and the changes a holder may make. */
export function documentCategoryResolvers(categories: DocumentCategoryService) {
  return {
    Query: {
      documentCategorySettings: (_parent, _args, context) =>
        categories.listSettings(context.getActor()),
      profilesLosingNewSensitiveCategory: (_parent, _args, context) =>
        categories.listLosingNewSensitive(context.getActor()),
    },
    DocumentsMutation: {
      createCategory: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DocumentCategoryCreatePayload"]>(
          async () => ({
            documentCategorySetting: await categories.create(context.getActor(), input),
          }),
          CREATE_ERRORS,
        ),
      renameCategory: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DocumentCategoryRenamePayload"]>(
          async () => ({
            documentCategorySetting: await categories.rename(context.getActor(), input),
          }),
          RENAME_ERRORS,
        ),
      reorderCategories: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DocumentCategoryReorderPayload"]>(
          async () => ({
            documentCategorySettings: await categories.reorder(context.getActor(), input),
          }),
          REORDER_ERRORS,
        ),
      setCategorySensitive: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DocumentCategorySensitivePayload"]>(
          async () => ({
            documentCategorySetting: await categories.setSensitive(context.getActor(), {
              ...input,
              confirmedGainingProfileKeys: input.confirmedGainingProfileKeys ?? null,
              confirmedLosingProfileKeys: input.confirmedLosingProfileKeys ?? null,
            }),
          }),
          SENSITIVE_ERRORS,
        ),
      setCategoryVisibility: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DocumentCategoryVisibilityPayload"]>(
          async () => ({
            documentCategorySetting: await categories.setVisibility(context.getActor(), input),
          }),
          VISIBILITY_ERRORS,
        ),
      deleteCategory: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DocumentCategoryDeletePayload"]>(
          async () => ({
            deletedDocumentCategoryKey: await categories.delete(context.getActor(), input.key),
          }),
          DELETE_ERRORS,
        ),
    },
    DocumentCategorySetting: {
      id: ({ key }) => key,
      approval: ({ approvalProcessKey }) =>
        approvalProcessKey ? toEnum(approvalProcessKey) : "NO_APPROVAL",
    },
  } satisfies Resolvers;
}
