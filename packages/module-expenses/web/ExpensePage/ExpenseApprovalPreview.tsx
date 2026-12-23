import { useQuery } from "@getbroccoli/web-sdk/data";
import { FilePreview, useRecordAttachments } from "@getbroccoli/web-sdk/records";
import type { ApprovalPreviewProps } from "@getbroccoli/web-sdk/tasks";
import { Skeleton } from "@getbroccoli/web-sdk/ui";
import { File as FileIcon } from "@phosphor-icons/react";

import { ExpenseReceiptHighlightsDocument } from "../__generated__/graphql";
import { t } from "../i18n";
import { drawable, ReceiptPreview } from "./ReceiptPreview";

/** An expense's receipt beside its approval, with a box round each value the reading took from it. */
export function ExpenseApprovalPreview({ recordId }: ApprovalPreviewProps) {
  const { attachments, loading } = useRecordAttachments("expenses.Expense", recordId);
  // A failed read leaves the receipt without its boxes.
  const { data } = useQuery(ExpenseReceiptHighlightsDocument, { variables: { id: recordId } });
  const image = attachments.find(({ mimeType }) => drawable(mimeType));
  const file = image ?? attachments[0];
  if (loading && !file) return <Skeleton className="h-80 rounded-xl" />;
  if (!file) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
        {t("expense.noReceipt")}
      </p>
    );
  }
  return (
    <figure className="flex min-w-0 flex-col gap-3">
      {image ? (
        <ReceiptPreview
          expenseId={recordId}
          highlights={data?.expense?.receiptHighlights ?? []}
          focused={null}
          boxFields={null}
        />
      ) : (
        <div className="flex h-[60vh] flex-col overflow-hidden rounded-xl border border-border">
          <FilePreview {...file} />
        </div>
      )}
      <figcaption className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
        <FileIcon aria-hidden className="size-4 shrink-0" />
        <a href={file.url} target="_blank" rel="noreferrer" className="truncate hover:underline">
          {file.name}
        </a>
      </figcaption>
    </figure>
  );
}
