import type { ApolloClient } from "@apollo/client";
import { useCache } from "@getbroccoli/web-sdk/data";
import { isNotFound, useRouter } from "@tanstack/react-router";

import {
  PageRecordAccessDocument,
  PageRecordDocument,
  RecordHistoryDocument,
  RecordListGroupsDocument,
  RecordListRowsDocument,
} from "@/__generated__/graphql";
import { recordListsRevision, useReadQuery, useRefetchQueries } from "@/apollo";

import { forgetAppPage, forgetRecordReads } from "./cache";
import { readAppPage } from "./readAppPage";

/** The attachments of a record or task open on the page, which the page action may have changed. */
const ATTACHMENT_QUERY_NAME = "RecordAttachments";

/**
 * Refreshes the page after a call, as `refreshPage` does. A failed read leaves the page as it was,
 * so the call still counts.
 */
export function useReadPageAgain(pageAddress: string): (above?: string) => Promise<void> {
  const router = useRouter();
  const cache = useCache();
  const query = useReadQuery();
  const refetchQueries = useRefetchQueries();
  return (above) =>
    refreshPage(router, { cache, query, refetchQueries }, pageAddress, above).catch(
      (error: unknown) => {
        // Only its name: an error's text may carry record values.
        console.error("Page failed to refresh after a call", (error as Error).name);
      },
    );
}

/**
 * Shows what a page action changed: loads the page again, for its title and route records, and
 * reads its record lists, records, history and open attachments again, which a reload alone leaves
 * as they were. When the call put the page's record out of the viewer's reach, opens the page
 * `above` instead.
 */
export async function refreshPage(
  router: {
    invalidate: () => Promise<void>;
    navigate: (to: { href: string; replace: boolean }) => Promise<void>;
  },
  apolloClient: Pick<ApolloClient, "cache" | "query" | "refetchQueries">,
  pageAddress: string,
  above?: string,
): Promise<void> {
  forgetAppPage(apolloClient.cache, pageAddress);
  recordListsRevision(recordListsRevision() + 1);
  if (above && (await isGone(apolloClient, pageAddress))) {
    forgetRecordReads(apolloClient.cache);
    return router.navigate({ href: above, replace: true });
  }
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

/** Whether the viewer can no longer open the page; one still there stays cached for the router. */
async function isGone(
  apolloClient: Pick<ApolloClient, "query">,
  pageAddress: string,
): Promise<boolean> {
  try {
    await readAppPage(apolloClient, pageAddress);
    return false;
  } catch (error) {
    if (isNotFound(error)) return true;
    throw error;
  }
}
