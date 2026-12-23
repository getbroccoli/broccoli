import type { TaskDecisionItem } from "@getbroccoli/web-sdk/tasks";
import { Skeleton } from "@getbroccoli/web-sdk/ui";
import { Suspense } from "react";

import { approvalPreviews } from "../approvalPreviews";
import { ApprovalPreviewBoundary } from "./ApprovalPreviewBoundary";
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
    <ApprovalPreviewBoundary recordType={recordType} recordId={recordId} fallback={firstFile}>
      <Suspense fallback={<Skeleton className="h-80 rounded-xl" />}>
        <Preview recordId={recordId} />
      </Suspense>
    </ApprovalPreviewBoundary>
  );
}
