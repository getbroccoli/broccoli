import { mutationPayload } from "@getbroccoli/sdk/graphql";

import type { Resolvers, ResolversTypes } from "../../../core/graphql";
import type { SlackConnectionService, SlackWorkspace } from "../app";

export function createResolvers(slackConnection: SlackConnectionService): Resolvers {
  return {
    Query: {
      slackConnection: async (_parent, _args, context) => {
        const connection = await slackConnection.getSlackConnection(context.getActor());
        return connection && toGraphql(connection);
      },
    },
    Mutation: {
      slack: () => ({}),
    },
    SlackMutations: {
      connectWithBotToken: (_parent, { botToken }, context) =>
        mutationPayload<ResolversTypes["SlackConnectWithBotTokenPayload"]>(async () => {
          const workspace = await slackConnection.connectWithBotToken(context.getActor(), botToken);
          return { slackConnection: toGraphql(workspace) };
        }, ["INVALID_INPUT", "UNAVAILABLE", "CONFLICT"]),
    },
  };
}

function toGraphql({ teamName }: SlackWorkspace): ResolversTypes["SlackConnection"] {
  return { id: "slack", workspaceName: teamName };
}
