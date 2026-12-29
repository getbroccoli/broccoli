import { LabelChips, RecordLabelPicker } from "@/features/labels";

import type { DocumentRow } from "./cache";

type Props = {
  document: DocumentRow;
  /** Whether the button that changes them looks like a form field. */
  bordered?: boolean;
};

/** A document's labels, which whoever may edit the document changes in place. */
export function DocumentLabels({ document, bordered }: Props) {
  const labelIds = document.labels.map(({ id }) => id);
  if (!document.access.canUpdate) return <LabelChips ids={labelIds} />;
  return (
    <RecordLabelPicker
      record={{ recordType: "DOCUMENT", recordId: document.id }}
      labelIds={labelIds}
      canChange
      bordered={bordered}
    />
  );
}
