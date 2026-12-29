import type { ApolloClient } from "@apollo/client";

import { ModuleOptionsSettingsDocument } from "@/__generated__/graphql";

/** The modules whose settings the signed-in user may change, by label, for Settings' gates. */
export async function readModuleOptionsPages(
  apolloClient: ApolloClient,
): Promise<{ id: string; label: string }[]> {
  const { data } = await apolloClient.query({ query: ModuleOptionsSettingsDocument });
  return data?.moduleOptions ?? [];
}
