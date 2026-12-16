import { type ApolloClient, makeVar } from "@apollo/client";

/** Grows when the viewer's access resets, so lists hide exact totals until they read their records again. */
export const recordListTotalsReset = makeVar(0);

/** Grows when an access reset settles, so lists keep their totals hidden and wait to read until then. */
export const recordListTotalsSettled = makeVar(0);

/**
 * Starts an access reset: lists hide exact totals and stop reading until `settleRecordListTotals` of the
 * returned version. Returns the reset's version.
 */
export function clearRecordListTotals(): number {
  const version = recordListTotalsReset() + 1;
  recordListTotalsReset(version);
  return version;
}

/** Lets lists read again after the access reset of `version`; totals stay hidden until the latest settles. */
export function settleRecordListTotals(version: number): void {
  if (recordListTotalsSettled() < version) recordListTotalsSettled(version);
}

/**
 * Drops cached data after access changed and reads active queries again without cancelling in-flight
 * queries, which `resetStore` does: a cancelled route loader replaces the page with the error boundary.
 */
export async function clearCacheForAccess(apolloClient: ApolloClient): Promise<void> {
  await apolloClient.cache.reset();
  // Active queries report their own failure; the rest keep reading under the new access.
  await apolloClient.refetchQueries({ include: "active" }).catch(() => undefined);
}
