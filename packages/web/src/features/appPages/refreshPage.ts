import type { ApolloClient } from "@apollo/client";

import {
  PageRecordAccessDocument,
  PageRecordDocument,
  RecordHistoryDocument,
  RecordListRowsDocument,
} from "@/__generated__/graphql";

import { forgetAppPage } from "./cache";

/**
 * Shows what a page action changed: reads the page at this address again, for its title and route
 * records, and its record lists, records and history, which a reload alone leaves as they were.
 */
export async function refreshPage(
  router: { invalidate: () => Promise<void> },
  apolloClient: ApolloClient,
  pageAddress: string,
): Promise<void> {
  forgetAppPage(apolloClient.cache, pageAddress);
  await Promise.all([
    router.invalidate(),
    apolloClient.refetchQueries({
      include: [
        RecordListRowsDocument,
        PageRecordDocument,
        PageRecordAccessDocument,
        RecordHistoryDocument,
      ],
      // A skipped query waits in standby with placeholder variables, which the server refuses.
      onQueryUpdated: (query) => query.options.fetchPolicy !== "standby",
    }),
  ]);
}
