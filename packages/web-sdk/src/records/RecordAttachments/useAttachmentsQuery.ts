import { toast } from "sonner";

import type { RecordAttachmentsQuery } from "../../__generated__/graphql";
import { RecordAttachmentsDocument } from "../../__generated__/graphql";
import { t } from "../../copy";
import { useQuery } from "../../data";
import { RECORD_HISTORY_QUERY } from "../recordHistoryQuery";

/** The query's operation name, which a page refetches after an upload or a delete. */
export const RECORD_ATTACHMENTS_QUERY = "RecordAttachments";
export const RECORD_ATTACHMENT_IMAGES_QUERY = "RecordAttachmentImages";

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

/** The attachments and what the viewer may do to them, as a query's answer holds; empty and false before it. */
export function attachmentsOf(data: RecordAttachmentsQuery | undefined) {
  const found = data?.recordAttachments;
  const page = found?.attachments;
  return {
    attachments: page?.edges.map(({ node }) => node) ?? [],
    canChange: found?.canChange ?? false,
    keptReason: found?.keptReason ?? null,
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

/** Brings the attachment list and its history up to date after the upload route stores a file. */
export function refreshAfterUpload({
  client,
  recordType,
  recordId,
}: {
  client: AttachmentsQuery["client"];
  recordType: string;
  recordId: string;
}) {
  void client
    .refetchQueries({
      include: [RECORD_ATTACHMENTS_QUERY, RECORD_ATTACHMENT_IMAGES_QUERY, RECORD_HISTORY_QUERY],
      onQueryUpdated: (query) =>
        query.queryName === RECORD_HISTORY_QUERY ||
        (query.variables.recordType === recordType && query.variables.recordId === recordId),
    })
    .catch(() => toast.error(t("attachments.refreshFailed")));
}
