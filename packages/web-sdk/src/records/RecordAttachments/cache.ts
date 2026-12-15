import { type ApolloCache, evictRecord } from "../../data";
import { RecordAttachmentsDocument } from "../../__generated__/graphql";

/** Drops a deleted attachment from the cache, keeping the record's loaded attachment pages. */
export function forgetRecordAttachment(
  cache: ApolloCache,
  recordType: string,
  recordId: string,
  attachmentId: string,
): void {
  const variables = { recordType, recordId };
  const data = cache.readQuery({ query: RecordAttachmentsDocument, variables });
  if (data) {
    const { attachments, ...recordAttachments } = data.recordAttachments;
    cache.writeQuery({
      query: RecordAttachmentsDocument,
      variables,
      data: {
        recordAttachments: {
          ...recordAttachments,
          attachments: {
            ...attachments,
            edges: attachments.edges.filter(({ node }) => node.id !== attachmentId),
          },
        },
      },
    });
  }
  evictRecord(cache, "RecordAttachment", attachmentId);
}
