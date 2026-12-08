import type { RecordAttachmentsQuery } from "../../__generated__/graphql";
import { RecordAttachmentsDocument } from "../../__generated__/graphql";
import { useQuery } from "../../data";

/** The query's operation name, which a page refetches after an upload or a delete. */
export const RECORD_ATTACHMENTS_QUERY = "RecordAttachments";

/** A record's attachments as the server answers, shared by the component and `useRecordAttachments`. */
export function useAttachmentsQuery(recordType: string, recordId: string) {
  return useQuery(RecordAttachmentsDocument, {
    variables: { recordType, recordId },
    skip: recordId === "",
  });
}

/** The attachments and the viewer's change right a query's answer holds; empty and false before it. */
export function attachmentsOf(data: RecordAttachmentsQuery | undefined) {
  const found = data?.recordAttachments;
  return {
    attachments: found?.attachments.edges.map(({ node }) => node) ?? [],
    canChange: found?.canChange ?? false,
  };
}
