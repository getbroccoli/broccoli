import { RecordAttachmentsSection } from "./RecordAttachmentsSection";

type Props = {
  recordType: string;
  recordId: string;
  /** `side` previews beside the list from `lg` up and keeps the Sheet below it; the default is `sheet`. */
  preview?: "sheet" | "side";
};

/**
 * A record's attachments as the viewer may see them: each opens a preview, and Add file and Delete
 * show only to a viewer who may update the record.
 */
export function RecordAttachments({ recordType, recordId, preview = "sheet" }: Props) {
  // Keying by record drops the previous record's upload rows, so no upload state outlives its record.
  return (
    <RecordAttachmentsSection
      key={`${recordType}:${recordId}`}
      recordType={recordType}
      recordId={recordId}
      preview={preview}
    />
  );
}
