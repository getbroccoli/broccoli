import type { ApolloCache } from "@apollo/client";

import { StudioDocument } from "@/__generated__/graphql";

/** Puts the auto-publish answer in the cached Studio read, so the switch moves without a refetch. */
export function rememberAutoPublish(cache: ApolloCache, on: boolean): void {
  cache.updateQuery({ query: StudioDocument }, (data) =>
    data ? { ...data, sandboxes: { ...data.sandboxes, autoPublish: on } } : data,
  );
}
