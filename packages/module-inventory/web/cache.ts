import type { ApolloCache } from "@getbroccoli/web-sdk/data";

/** Every cached read of records or their history: an asset's change moves it between lists. */
const RECORD_READS = ["records", "recordsByIds", "recordGroups", "recordHistory"] as const;

/** Drops what a bulk change made stale, so each list or asset reads again when it next opens. */
export function forgetAssets(cache: ApolloCache): void {
  cache.batch({
    update(current) {
      for (const fieldName of RECORD_READS) current.evict({ id: "ROOT_QUERY", fieldName });
      current.gc();
    },
  });
}
