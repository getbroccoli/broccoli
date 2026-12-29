import { mutationPayload } from "@getbroccoli/sdk/graphql";

import { spendRecordPage, type Resolvers, type ResolversTypes } from "../../graphql";
import { createPageListViewService, type PageListViewDependencies } from "../app";

export function createResolvers(dependencies: PageListViewDependencies): Resolvers {
  const { listViews } = dependencies;
  const views = createPageListViewService(dependencies);
  return {
    Query: {
      pageListViews: (_parent, { path }, context) => {
        spendRecordPage(context);
        return views.names(context.getActor(), path);
      },
      recordsInView: (_parent, { path, name, first, ...args }, context) => {
        spendRecordPage(context);
        return views.recordsInView(context.getActor(), path, name, {
          ...args,
          first: first ?? undefined,
        });
      },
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
