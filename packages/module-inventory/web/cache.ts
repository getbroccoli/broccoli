import type { ApolloCache } from "@getbroccoli/web-sdk/data";

/** Every cached read of records or their history: an asset's change moves it between lists. */
const RECORD_READS = ["records", "recordsByIds", "recordGroups", "recordHistory"] as const;

/** Marks setup finished on the cached pages it opened in place of, so they open from now on. */
export function rememberSetupFinished(cache: ApolloCache): void {
  for (const id of ["/inventory", "/my-inventory"]) {
    cache.modify({
      id: cache.identify({ __typename: "AppPage", id }),
      fields: { opensFirst: () => null },
    });
  }
}

/** Drops what a change to many records made stale, so each list or asset reads again when it next opens. */
export function forgetAssets(cache: ApolloCache): void {
  cache.batch({
    update(current) {
      for (const fieldName of RECORD_READS) current.evict({ id: "ROOT_QUERY", fieldName });
      current.gc();
    },
  });
}
