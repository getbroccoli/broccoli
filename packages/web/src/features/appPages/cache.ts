import type { ApolloCache } from "@apollo/client";
import { evictRecord } from "@getbroccoli/web-sdk/data";

import { hasBroadRecordChange, onRecordChanged } from "@/apollo";

/** Drops the page at this address, so the router's next read of it comes from the server. */
export function forgetAppPage(cache: ApolloCache, address: string): void {
  evictRecord(cache, "AppPage", address);
}

/**
 * Drops cached record reads. A save that opens another page does not refresh the one it left, and
 * this tab is not told of its own save, so the next page would keep showing the old values.
 */
export function forgetRecordReads(cache: ApolloCache): void {
  cache.modify({
    id: "ROOT_QUERY",
    fields: (value: unknown, { storeFieldName, DELETE }) =>
      storeFieldName.startsWith("recordsByIds(") ? DELETE : value,
  });
}

/**
 * Drops cached pages when a record they name changes; `main.tsx` calls it once. A page is JSON the
 * graph cannot link to a record, so another person's rename shows on the page's next visit.
 */
export function forgetAppPagesOnRecordChange(): void {
  onRecordChanged((cache, record) => {
    // Any other record may link to the deleted one, by an id in its JSON values.
    if (record.operation === "DELETED") forgetRecordReads(cache);
    if (record.id || hasBroadRecordChange([record])) forgetAppPagesShowing(cache, record.id);
  });
}

/**
 * Drops every cached page whose route names the record, by the id its answer keeps. A change too
 * large to name its records may be of any page's, so without an id every page goes.
 */
function forgetAppPagesShowing(cache: ApolloCache, recordId: string | undefined): void {
  const store = cache.extract() as Record<string, Record<string, unknown>>;
  for (const [id, fields] of Object.entries(store)) {
    if (!id.startsWith("AppPage:") || fields.stateJson === undefined) continue;
    if (recordId === undefined || JSON.stringify(fields.stateJson).includes(recordId))
      cache.evict({ id });
  }
}
