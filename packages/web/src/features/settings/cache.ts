import type { ApolloCache } from "@apollo/client";
import { evictRecord } from "@broccoli/web-sdk/data";

/** Removes a deleted department from every cached list. */
export function forgetDepartment(cache: ApolloCache, id: string): void {
  evictRecord(cache, "Department", id);
}

/** Removes a deleted location from every cached list. */
export function forgetLocation(cache: ApolloCache, id: string): void {
  evictRecord(cache, "Location", id);
}

/** Drops cached terms, so an open stack fetches them again, or lists leave them out once deleted. */
export function forgetTerms(cache: ApolloCache, id: string): void {
  evictRecord(cache, "Terms", id);
}
