import { attachmentRefusalOf, attachmentUploadErrorText } from "./attachmentRefusal";
import { sendAttachment, UPLOAD_ABORTED } from "./attachmentUpload";
import {
  attachmentsOf,
  loadMoreAttachments,
  refreshAfterUpload,
  useAttachmentsQuery,
} from "./useAttachmentsQuery";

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
    upload: canChange
      ? async (file: File, signal?: AbortSignal) => {
          if (signal?.aborted) return { refusal: attachmentUploadErrorText(UPLOAD_ABORTED) };
          const refusal = attachmentRefusalOf(file);
          if (refusal) return { refusal: attachmentUploadErrorText(refusal) };
          const { result, cancel } = sendAttachment(file, recordType, recordId);
          signal?.addEventListener("abort", cancel, { once: true });
          const outcome = await result.finally(() => signal?.removeEventListener("abort", cancel));
          if (signal?.aborted) return { refusal: attachmentUploadErrorText(UPLOAD_ABORTED) };
          if (typeof outcome === "string") return { refusal: attachmentUploadErrorText(outcome) };
          refreshAfterUpload(query);
          return outcome;
        }
      : undefined,
    loading: query.loading,
    hasMore: hasNextPage,
    loadMore: () => loadMoreAttachments(query),
  };
}
