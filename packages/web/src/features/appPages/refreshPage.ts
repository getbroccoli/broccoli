import type { ApolloClient } from "@apollo/client";
import { useCache } from "@getbroccoli/web-sdk/data";
import { useRouter } from "@tanstack/react-router";

import {
  PageRecordAccessDocument,
  PageRecordDocument,
  RecordHistoryDocument,
  RecordListGroupsDocument,
  RecordListRowsDocument,
} from "@/__generated__/graphql";
import { recordListsRevision, useRefetchQueries } from "@/apollo";

import { forgetAppPage } from "./cache";

/** The attachments of a record or task open on the page, which the page action may have changed. */
const ATTACHMENT_QUERY_NAME = "RecordAttachments";

/** Refreshes the page after a call. A failed read leaves the page as it was, so the call still counts. */
export function useReadPageAgain(pageAddress: string): () => Promise<void> {
  const router = useRouter();
  const cache = useCache();
  const refetchQueries = useRefetchQueries();
  return () =>
    refreshPage(router, { cache, refetchQueries }, pageAddress).catch((error: unknown) => {
      // Only its name: an error's text may carry record values.
      console.error("Page failed to refresh after a call", (error as Error).name);
    });
}

/**
 * Shows what a page action changed: loads the page again, for its title and route records, and
 * reads its record lists, records, history and open attachments again, which a reload alone leaves
 * as they were.
 */
export async function refreshPage(
  router: { invalidate: () => Promise<void> },
  apolloClient: Pick<ApolloClient, "cache" | "refetchQueries">,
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
