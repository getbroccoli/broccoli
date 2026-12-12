import type { ApolloCache } from "@apollo/client";
import { evictRecord } from "@getbroccoli/web-sdk/data";

/** Drops the page at this address, so the router's next read of it comes from the server. */
export function forgetAppPage(cache: ApolloCache, address: string): void {
  evictRecord(cache, "AppPage", address);
}
