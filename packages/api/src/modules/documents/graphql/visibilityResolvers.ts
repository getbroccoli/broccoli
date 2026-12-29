import { invalidInput } from "@getbroccoli/sdk";
import { mutationPayload } from "@getbroccoli/sdk/graphql";

import { perRequest, type Resolvers, type ResolversTypes } from "../../../core/graphql";
import type { DocumentVisibilityService, FirstDocumentCategoriesService } from "../app";
import { isEmployeeDocumentVisibility } from "../domain";

/** Setting documents up, and who sees each employee document. */
export function documentVisibilityResolvers(
  visibility: DocumentVisibilityService,
  firstCategories: FirstDocumentCategoriesService,
) {
  // Whether the caller chooses who sees a category's files; their grants read once per request.
  const choosesVisibility = perRequest((context) =>
    visibility.choosesVisibility(context.getActor()),
  );
  return {
    Query: {
      documentSetup: (_parent, _args, context) => firstCategories.readSetup(context.getActor()),
    },
    DocumentSetup: {
      suggestions: ({ suggestions }) => [...suggestions],
    },
    DocumentsMutation: {
      setDocumentVisibility: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["SetDocumentVisibilityPayload"]>(async () => {
          const chosen = input.visibility;
          if (!isEmployeeDocumentVisibility(chosen)) {
            throw invalidInput([{ field: "visibility", code: "invalid_visibility" }]);
          }
          const change = { id: input.id, visibility: chosen };
          return { document: await visibility.setVisibility(context.getActor(), change) };
        }, ["INVALID_INPUT", "NOT_FOUND"]),
      setUpWithoutCategories: (_parent, _args, context) =>
        mutationPayload<ResolversTypes["DocumentSetupPayload"]>(
          async () => ({
            documentSetup: await firstCategories.setUpWithoutCategories(context.getActor()),
          }),
          SETUP_ERRORS,
        ),
      setUpWithCategories: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DocumentSetupPayload"]>(
          async () => ({
            documentSetup: await firstCategories.setUpWithCategories(context.getActor(), input),
          }),
          SETUP_ERRORS,
        ),
    },
    EmployeeDocumentCategory: {
      canChooseVisibility: async ({ category }, _args, context) =>
        (await choosesVisibility(context))(category.key),
    },
    Document: {
      canChangeVisibility: async ({ category, employeeId }, _args, context) =>
        employeeId !== null && (await choosesVisibility(context))(category),
    },
  } satisfies Resolvers;
}

const SETUP_ERRORS = ["INVALID_INPUT", "CONFLICT"] as const;
