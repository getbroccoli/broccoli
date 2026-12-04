import type { ApolloClient } from "@apollo/client";

import { type ManualProcessLayout, ManualProcessLayoutsDocument } from "@/__generated__/graphql";

/**
 * How a manual process's pages show, read before its page renders so the frame never changes
 * under it. A process the build does not run opens with navigation, where its page is not found.
 */
export async function readManualProcessLayout(
  apolloClient: ApolloClient,
  moduleId: string,
  processKey: string,
): Promise<ManualProcessLayout> {
  const { data } = await apolloClient.query({ query: ManualProcessLayoutsDocument });
  const process = data?.manualProcesses.find(
    (candidate) => candidate.moduleId === moduleId && candidate.key === processKey,
  );
  return process?.layout ?? "WITH_NAVIGATION";
}
