import { attachmentsOf, useAttachmentsQuery } from "./useAttachmentsQuery";

/**
 * One record's attachments and whether the viewer may change them, for a page that shows them
 * beside another component such as Markdown; it sends the same one query as `RecordAttachments`.
 */
export function useRecordAttachments(recordType: string, recordId: string) {
  const { data, loading } = useAttachmentsQuery(recordType, recordId);
  const { attachments, canChange } = attachmentsOf(data);
  return {
    attachments: attachments.map(({ id, name, mimeType, sizeBytes, url }) => ({
      id,
      name,
      mimeType,
      sizeBytes,
      url,
    })),
    canChange,
    loading,
  };
}
