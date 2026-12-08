import type { ApolloClient } from "@apollo/client";

import { PageRecordDocument, RecordListRowsDocument } from "@/__generated__/graphql";

/**
 * Shows what a page action changed: loads the page again, for its title and route records, and
 * its record lists, which skip the cache and so stay as they were on a reload alone.
 */
export async function refreshPage(
  router: { invalidate: () => Promise<void> },
  apolloClient: ApolloClient,
): Promise<void> {
  await Promise.all([
    router.invalidate(),
    apolloClient.refetchQueries({ include: [RecordListRowsDocument, PageRecordDocument] }),
  ]);
}
