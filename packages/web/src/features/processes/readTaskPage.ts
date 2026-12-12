import type { ApolloClient } from "@apollo/client";
import { notFound } from "@tanstack/react-router";

import { TaskPageDocument } from "@/__generated__/graphql";

/**
 * The page a task gives the viewer, read before it renders so its frame never changes under it;
 * from the server each time, as the task may have moved on. Throws the router's not found when
 * the task gives the viewer no page to do.
 */
export async function readTaskPage(apolloClient: ApolloClient, taskId: string) {
  const { data } = await apolloClient.query({
    query: TaskPageDocument,
    variables: { taskId },
    // The task's page moves on with its run, which no nudge for this task names.
    fetchPolicy: "network-only",
  });
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's not-found signal is a plain object.
  if (!data?.taskPage) throw notFound();
  return data.taskPage;
}
