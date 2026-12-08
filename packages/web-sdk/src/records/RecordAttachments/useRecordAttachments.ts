import { attachmentsOf, loadMoreAttachments, useAttachmentsQuery } from "./useAttachmentsQuery";

/**
 * One record's attachments and whether the viewer may change them, for a page that shows them
 * beside another component such as Markdown; it sends the same one query as `RecordAttachments`,
 * and `loadMore` reaches the pages after the first.
 */
export function useRecordAttachments(recordType: string, recordId: string) {
  const query = useAttachmentsQuery(recordType, recordId);
  const { attachments, canChange, hasNextPage } = attachmentsOf(query.data);
  return {
    attachments: attachments.map(({ id, name, mimeType, sizeBytes, url }) => ({
      id,
      name,
      mimeType,
      sizeBytes,
      url,
    })),
    canChange,
    loading: query.loading,
    hasMore: hasNextPage,
    loadMore: () => loadMoreAttachments(query),
  };
}
