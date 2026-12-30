import type { TaskDecisionItem } from "@getbroccoli/web-sdk/tasks";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import { ModulePart } from "@/lib/modules";

import { approvalPreviews } from "../approvalPreviews";
import { RecordFilePreview } from "./RecordFilePreview";

/** The record one item decides: its module's own preview, else its first file. */
export function ApprovalItemPreview({ item }: { item: TaskDecisionItem }) {
  const previews = approvalPreviews.useParts().flat();
  const { recordType, recordId } = item;
  if (!recordType || !recordId) return null;
  const Preview = previews.find((part) => part.recordType === recordType)?.component;
  const firstFile = <RecordFilePreview recordType={recordType} recordId={recordId} />;
  if (!Preview) return firstFile;
  return (
    <ModulePart
      name={`approval preview ${recordType} ${recordId}`}
      loading={<Skeleton className="h-80 rounded-xl" />}
      failed={firstFile}
    >
      <Preview recordId={recordId} />
    </ModulePart>
  );
}
