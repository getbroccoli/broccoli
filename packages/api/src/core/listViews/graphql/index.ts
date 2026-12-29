import { mutationPayload } from "@getbroccoli/sdk/graphql";

import type { Resolvers, ResolversTypes } from "../../graphql";
import type { ListViewService } from "../app";

export function createResolvers(listViews: ListViewService): Resolvers {
  return {
    Query: {
      listViews: (_parent, { listId }, context) => listViews.list(context.getActor(), listId),
    },
    Mutation: {
      saveListView: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ListViewSavePayload"]>(
          async () => ({ listView: await listViews.save(context.getActor(), input) }),
          ["INVALID_INPUT", "NOT_FOUND"],
        ),
      deleteListView: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ListViewDeletePayload"]>(async () => {
          const { deletedViewId, listView } = await listViews.delete(context.getActor(), input);
          return { listView, deletedListViewId: deletedViewId };
        }, ["INVALID_INPUT", "NOT_FOUND"]),
      restoreBuiltInListViews: (_parent, { listId }, context) =>
        mutationPayload<ResolversTypes["ListViewRestoreBuiltInsPayload"]>(
          async () => ({
            deletedListViewIds: await listViews.restoreBuiltIns(context.getActor(), listId),
          }),
          ["INVALID_INPUT"],
        ),
      reorderListViews: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ListViewReorderPayload"]>(
          async () => ({ listViews: await listViews.reorder(context.getActor(), input) }),
          ["INVALID_INPUT"],
        ),
    },
  };
}
