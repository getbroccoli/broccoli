import type { ApolloClient } from "@apollo/client";
import { notFound, redirect } from "@tanstack/react-router";

import { type AppPageQuery, AppPageDocument } from "@/__generated__/graphql";

// Registers the page's stale marking for a changed record it names.
import "./cache";

/**
 * The app page at this address, as the viewer, before it renders. Its own save evicts it before the
 * router reads it again. Throws the router's not found when no page of a running module matches,
 * or its record can't be read, and a redirect to the page that opens first in this one's place.
 */
export async function readAppPage(
  apolloClient: Pick<ApolloClient, "query">,
  path: string,
): Promise<NonNullable<AppPageQuery["appPage"]>> {
  const { data } = await apolloClient.query({
    query: AppPageDocument,
    variables: { path },
    // A read that starts after an older one never joins it, so the page never shows the older answer.
    context: { queryDeduplication: false },
  });
  if (!data?.appPage) throw notFound();
  const { opensFirst } = data.appPage;
  if (opensFirst) throw redirect({ href: opensFirst, replace: true });
  return data.appPage;
}
