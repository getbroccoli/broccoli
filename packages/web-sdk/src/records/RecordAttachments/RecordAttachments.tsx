import { RecordAttachmentsSection } from "./RecordAttachmentsSection";

type Props = {
  recordType: string;
  recordId: string;
};

/**
 * A record's attachments as the viewer may see them: each opens as a download, and Add file and
 * Delete show only to a viewer who may update the record.
 */
export function RecordAttachments({ recordType, recordId }: Props) {
  // Keying by record drops the previous record's upload rows, so no upload state outlives its record.
  return (
    <RecordAttachmentsSection
      key={`${recordType}:${recordId}`}
      recordType={recordType}
      recordId={recordId}
    />
  );
}
