import type { ApolloCache } from "@apollo/client";

/** Drops the page at this address, so the router's next read of it comes from the server. */
export function forgetAppPage(cache: ApolloCache, address: string): void {
  const id = cache.identify({ __typename: "AppPage", id: address });
  if (id) cache.evict({ id });
}
