import type { ApolloClient } from "@apollo/client";

import {
  PageRecordAccessDocument,
  PageRecordDocument,
  RecordHistoryDocument,
  RecordListGroupsDocument,
  RecordListRowsDocument,
} from "@/__generated__/graphql";
import { recordListsRevision } from "@/apollo";

import { forgetAppPage } from "./cache";

/** The attachments of a record or task open on the page, which the page action may have changed. */
const ATTACHMENT_QUERY_NAME = "RecordAttachments";

/**
 * Shows what a page action changed: loads the page again, for its title and route records, and
 * reads its record lists, records, history and open attachments again, which a reload alone leaves
 * as they were.
 */
export async function refreshPage(
  router: { invalidate: () => Promise<void> },
  apolloClient: ApolloClient,
  pageAddress: string,
): Promise<void> {
  forgetAppPage(apolloClient.cache, pageAddress);
  recordListsRevision(recordListsRevision() + 1);
  await Promise.all([
    router.invalidate(),
    apolloClient.refetchQueries({
      include: [
        RecordListRowsDocument,
        RecordListGroupsDocument,
        PageRecordDocument,
        PageRecordAccessDocument,
        RecordHistoryDocument,
        ATTACHMENT_QUERY_NAME,
      ],
      // A skipped query waits in standby with placeholder variables, which the server refuses.
      onQueryUpdated: (query) => query.options.fetchPolicy !== "standby",
    }),
  ]);
}
