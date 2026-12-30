import { useQuery } from "@getbroccoli/web-sdk/data";
import { useRecordAttachments } from "@getbroccoli/web-sdk/records";
import type { ApprovalPreviewProps } from "@getbroccoli/web-sdk/tasks";
import { Skeleton } from "@getbroccoli/web-sdk/ui";
import { File as FileIcon } from "@phosphor-icons/react";

import { ExpenseReceiptHighlightsDocument } from "../__generated__/graphql";
import { t } from "../i18n";
import { ApprovedJourney } from "./ApprovedJourney";
import { ReceiptPreview } from "./ReceiptPreview";

/** An expense's receipt or journey beside its approval, with a box round each value the reading took, and a link to every file. */
export function ExpenseApprovalPreview({ recordId }: ApprovalPreviewProps) {
  const { attachments, loading, error } = useRecordAttachments("expenses.Expense", recordId);
  // A failed read leaves the receipt without its boxes.
  const { data } = useQuery(ExpenseReceiptHighlightsDocument, { variables: { id: recordId } });
  const file = attachments[0];
  // Mileage and per diem are paid at a rate, so the approver has no receipt to look for.
  const needsNone = data?.expense != null && data.expense.kind !== "RECEIPT";
  if (loading && !file) return <Skeleton className="h-80 rounded-xl" />;
  const mileage = data?.expense?.mileage;
  if (!file && mileage) {
    return (
      <div className="flex flex-col gap-2">
        <ApprovedJourney mileage={mileage} />
        {error && <p className="text-sm text-muted-foreground">{t("expense.receiptFailed")}</p>}
      </div>
    );
  }
  if (!file) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
        {error
          ? t("expense.receiptFailed")
          : needsNone
            ? t("expense.receiptNotNeeded")
            : t("expense.noReceipt")}
      </p>
    );
  }
  return (
    <figure className="flex min-w-0 flex-col gap-3">
      {mileage && <ApprovedJourney mileage={mileage} />}
      <ReceiptPreview
        expenseId={recordId}
        highlights={data?.expense?.receiptHighlights ?? []}
        focused={null}
        boxFields={null}
      />
      <figcaption className="flex flex-col gap-1 text-sm text-muted-foreground">
        {attachments.map(({ id, url, name }) => (
          <a
            key={id}
            href={url}
            target="_blank"
            rel="noreferrer"
            className="flex min-w-0 items-center gap-2 hover:underline"
          >
            <FileIcon aria-hidden className="size-4 shrink-0" />
            <span className="truncate">{name}</span>
          </a>
        ))}
      </figcaption>
    </figure>
  );
}
