import type { ApolloCache, MutationUpdaterFunction } from "@apollo/client";

import type {
  ConnectSlackWithBotTokenMutation,
  ConnectSlackWithBotTokenMutationVariables,
} from "@/__generated__/graphql";

/** The step shows the connected workspace at once, while its members are still imported. */
export const writeSlackConnection: MutationUpdaterFunction<
  ConnectSlackWithBotTokenMutation,
  ConnectSlackWithBotTokenMutationVariables,
  ApolloCache
> = (cache, { data }) => {
  const connection = data?.slack.connectWithBotToken.slackConnection;
  if (!connection) return;
  cache.modify({
    fields: { slackConnection: (_connection, { toReference }) => toReference({ ...connection }) },
  });
};

/** Removing Slack disconnected it: the cached connection goes with the source. */
export function forgetSlackConnection(cache: ApolloCache): void {
  cache.modify({ fields: { slackConnection: () => null } });
}
