import DataLoader from "dataloader";
import type { GraphqlContext } from "@broccoli/sdk/graphql";

import {
  mutationPayload,
  perRequest,
  type Resolvers,
  type ResolversTypes,
} from "../../../core/graphql";
import type { TermsPublishService } from "../app";

/** Publishing terms: whether they have unpublished changes, what Publish would reach, and Publish. */
export function termsPublishResolvers(publishing: TermsPublishService) {
  const unpublishedParts = perRequest(
    (context: GraphqlContext) =>
      new DataLoader<string, boolean>(async (termsIds) => {
        const withDrafts = await publishing.readTermsWithUnpublishedParts(
          context.getActor(),
          termsIds,
        );
        return termsIds.map((id) => withDrafts.has(id));
      }),
  );
  return {
    Terms: {
      hasUnpublishedChanges: async (terms, _args, context) =>
        terms.unpublishedWorkingWeek !== null || (await unpublishedParts(context).load(terms.id)),
      publishSuggestions: async (terms, { from }, context) => {
        const suggestions = await publishing.readPublishSuggestions(context.getActor(), {
          termsId: terms.id,
          from,
        });
        return {
          owners: suggestions.owners.map(({ owner, ...rest }) => ({
            ...rest,
            termsId: "termsId" in owner ? owner.termsId : null,
            employeeId: "employeeId" in owner ? owner.employeeId : null,
          })),
        };
      },
    },
    EmployeesMutations: {
      publishTerms: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["TermsPublishPayload"]>(async () => {
          return { terms: await publishing.publishTerms(context.getActor(), input) };
        }, ["INVALID_INPUT", "CONFLICT"]),
    },
  } satisfies Resolvers;
}
