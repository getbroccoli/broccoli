import type { ApolloClient } from "@apollo/client";

import {
  PageRecordDocument,
  RecordHistoryDocument,
  RecordListRowsDocument,
} from "@/__generated__/graphql";

/**
 * Shows what a page action changed: loads the page again, for its title and route records, and
 * reads its record lists, records and history again, which a reload alone leaves as they were.
 */
export async function refreshPage(
  router: { invalidate: () => Promise<void> },
  apolloClient: ApolloClient,
): Promise<void> {
  await Promise.all([
    router.invalidate(),
    apolloClient.refetchQueries({
      include: [RecordListRowsDocument, PageRecordDocument, RecordHistoryDocument],
      // A skipped query waits in standby with placeholder variables, which the server refuses.
      onQueryUpdated: (query) => query.options.fetchPolicy !== "standby",
    }),
  ]);
}
