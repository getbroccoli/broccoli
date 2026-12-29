import { mutationPayload } from "@getbroccoli/sdk/graphql";

import type { Resolvers, ResolversTypes } from "../../graphql";
import type { AppPageService } from "../app";

export function createResolvers(appPages: AppPageService): Resolvers {
  return {
    Query: {
      appPage: async (_parent, { path }, context) => {
        const page = await appPages.open(context.getActor(), path);
        return (
          page && {
            id: page.address,
            moduleId: page.moduleId,
            path: page.path,
            specJson: page.spec,
            stateJson: page.state,
            trailJson: page.trail,
            opensFirst: page.opensFirst,
          }
        );
      },
      appMenu: (_parent, _args, context) => {
        // Only people signed in see the menu.
        const ctx = context.getActor();
        return appPages.menu(ctx).map((entry) => ({ id: entry.path, ...entry }));
      },
    },
    Mutation: {
      appPages: () => ({}),
    },
    AppPagesMutations: {
      call: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["AppPageCallPayload"]>(
          async () => ({
            resultJson: await appPages.call(context.getActor(), {
              action: input.action,
              values: input.valuesJson,
            }),
          }),
          ["NOT_FOUND", "CONFLICT", "INVALID_INPUT"],
        ),
    },
  };
}
