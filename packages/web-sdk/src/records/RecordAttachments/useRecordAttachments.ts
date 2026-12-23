import { RecordAttachmentImagesDocument } from "../../__generated__/graphql";
import { useQuery } from "../../data";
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
 * beside another component such as Markdown. Pass attachment ids to load only those files.
 * Without ids it sends the same paginated query as `RecordAttachments`.
 */
export function useRecordAttachments(
  recordType: string,
  recordId: string,
  attachmentIds?: readonly string[],
) {
  const page = useAttachmentsQuery(recordType, attachmentIds === undefined ? recordId : "");
  const images = useQuery(RecordAttachmentImagesDocument, {
    variables: { recordType, recordId, ids: [...(attachmentIds ?? [])] },
    // Keep this subset out of the attachment list's cache entry.
    fetchPolicy: "no-cache",
    skip: !recordId || attachmentIds === undefined,
  });
  const listed = attachmentsOf(page.data);
  const matched = images.data?.recordAttachments;
  const byId = attachmentIds !== undefined;
  const attachments = byId ? (matched?.byIds ?? []) : listed.attachments;
  const canChange = byId ? matched?.canChange === true : listed.canChange;
  const query = byId ? images : page;
  return {
    attachments: attachments.map(({ id, name, mimeType, opensInline, sizeBytes, url }) => ({
      id,
      name,
      mimeType,
      opensInline,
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
          refreshAfterUpload({ client: query.client, recordType, recordId });
          return outcome;
        }
      : undefined,
    loading: query.loading,
    error: query.error,
    hasMore: !byId && listed.hasNextPage,
    loadMore: () => loadMoreAttachments(page),
  };
}
