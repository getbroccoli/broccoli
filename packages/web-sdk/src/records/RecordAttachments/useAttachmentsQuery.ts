import type { RecordAttachmentsQuery } from "../../__generated__/graphql";
import { RecordAttachmentsDocument } from "../../__generated__/graphql";
import { useQuery } from "../../data";

/** The query's operation name, which a page refetches after an upload or a delete. */
export const RECORD_ATTACHMENTS_QUERY = "RecordAttachments";

/** A record's attachments as the server answers, shared by the component and `useRecordAttachments`. */
export function useAttachmentsQuery(recordType: string, recordId: string) {
  return useQuery(RecordAttachmentsDocument, {
    variables: { recordType, recordId },
    // A file an agent added elsewhere shows when the record is opened again.
    fetchPolicy: "cache-and-network",
    skip: recordId === "",
  });
}

type AttachmentsQuery = ReturnType<typeof useAttachmentsQuery>;

/** The attachments and the viewer's change right a query's answer holds; empty and false before it. */
export function attachmentsOf(data: RecordAttachmentsQuery | undefined) {
  const found = data?.recordAttachments;
  const page = found?.attachments;
  return {
    attachments: page?.edges.map(({ node }) => node) ?? [],
    canChange: found?.canChange ?? false,
    hasNextPage: page?.pageInfo.hasNextPage ?? false,
  };
}

/** Fetches the page after the one shown and merges it into that page, as the lists do. */
export function loadMoreAttachments({
  data,
  fetchMore,
}: Pick<AttachmentsQuery, "data" | "fetchMore">): Promise<void> {
  const after = data?.recordAttachments.attachments.pageInfo.endCursor;
  if (!after) return Promise.resolve();
  return fetchMore({
    variables: { after },
    updateQuery: (current, { fetchMoreResult }) =>
      current.recordAttachments.attachments.pageInfo.endCursor === after
        ? {
            recordAttachments: {
              ...fetchMoreResult.recordAttachments,
              attachments: {
                ...fetchMoreResult.recordAttachments.attachments,
                edges: [
                  ...current.recordAttachments.attachments.edges,
                  ...fetchMoreResult.recordAttachments.attachments.edges,
                ],
              },
            },
          }
        : current,
  }).then(() => undefined);
}
