import type { ApolloCache } from "@apollo/client";
import { evictRecord } from "@getbroccoli/web-sdk/data";

import { onRecordChanged } from "@/apollo";

/** Drops the page at this address, so the router's next read of it comes from the server. */
export function forgetAppPage(cache: ApolloCache, address: string): void {
  evictRecord(cache, "AppPage", address);
}

// A page is JSON the graph cannot link to a record, so a change to a record it names drops it:
// another person's rename shows on the page's next visit, as reading the server each time did.
onRecordChanged((cache, { id }) => {
  if (id) forgetAppPagesShowing(cache, id);
});

/** Drops every cached page whose route names the record, by the id its answer keeps. */
function forgetAppPagesShowing(cache: ApolloCache, recordId: string): void {
  const store = cache.extract() as Record<string, Record<string, unknown>>;
  for (const [id, fields] of Object.entries(store)) {
    if (!id.startsWith("AppPage:") || fields.stateJson === undefined) continue;
    if (JSON.stringify(fields.stateJson).includes(recordId)) cache.evict({ id });
  }
}
