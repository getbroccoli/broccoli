import type { ApolloClient } from "@apollo/client";
import { notFound } from "@tanstack/react-router";

import { type AppPageQuery, AppPageDocument } from "@/__generated__/graphql";

/**
 * The app page at this address, read from the server each time, as the viewer, before it renders.
 * Throws the router's not found when no page of a running module matches, or its record can't be read.
 */
export async function readAppPage(
  apolloClient: ApolloClient,
  path: string,
): Promise<NonNullable<AppPageQuery["appPage"]>> {
  const { data } = await apolloClient.query({
    query: AppPageDocument,
    variables: { path },
    // A page shows what its module computes for the viewer now, which no nudge names.
    fetchPolicy: "network-only",
  });
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's not-found signal is a plain object.
  if (!data?.appPage) throw notFound();
  return data.appPage;
}
