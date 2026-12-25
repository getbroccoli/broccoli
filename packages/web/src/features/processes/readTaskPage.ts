import type { ApolloClient } from "@apollo/client";
import { notFound } from "@tanstack/react-router";

import { TaskPageDocument } from "@/__generated__/graphql";

/**
 * The page a task gives the viewer, read before it renders so its frame never changes under it.
 * The page reads the task, whose changes the live nudges mark, so it reads again once one moved it
 * on. Throws the router's not found when the task gives the viewer no page to do.
 */
export async function readTaskPage(apolloClient: ApolloClient, taskId: string) {
  const { data } = await apolloClient.query({
    query: TaskPageDocument,
    variables: { taskId },
  });
  if (!data?.taskPage) throw notFound();
  return data.taskPage;
}
