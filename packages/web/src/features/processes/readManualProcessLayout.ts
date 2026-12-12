import type { ApolloClient } from "@apollo/client";
import { notFound } from "@tanstack/react-router";

import { type ManualProcessLayout, ManualProcessesDocument } from "@/__generated__/graphql";

/**
 * How a manual process's pages show, read before its page renders so the frame never changes
 * under it. Read from the server each time, since a tab may outlive a deployment that changed it;
 * the answer refreshes the menu's cached catalog too. Throws the router's not found for a process
 * the build does not run.
 */
export async function readManualProcessLayout(
  apolloClient: ApolloClient,
  moduleId: string,
  processKey: string,
): Promise<ManualProcessLayout> {
  const { data } = await apolloClient.query({
    query: ManualProcessesDocument,
    // A tab may outlive a deployment that changed the layout.
    fetchPolicy: "network-only",
  });
  const process = data?.manualProcesses.find(
    (candidate) => candidate.moduleId === moduleId && candidate.key === processKey,
  );
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's not-found signal is a plain object.
  if (!process) throw notFound();
  return process.layout;
}
