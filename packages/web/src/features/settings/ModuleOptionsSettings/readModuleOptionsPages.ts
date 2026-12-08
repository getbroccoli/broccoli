import type { ApolloClient } from "@apollo/client";

import { ModuleOptionsSettingsDocument } from "@/__generated__/graphql";

/** The ids of the modules whose settings the signed-in user may change, by label, for Settings' gates. */
export async function readModuleOptionsPages(apolloClient: ApolloClient): Promise<string[]> {
  const { data } = await apolloClient.query({ query: ModuleOptionsSettingsDocument });
  return (data?.moduleOptions ?? []).map(({ id }) => id);
}
