import { useRecordAttachments } from "@getbroccoli/web-sdk/records";
import { type FocusEvent, useState } from "react";

import type { ExpenseReceiptHighlightField, ExpensePartsFragment } from "../__generated__/graphql";
import { t } from "../i18n";

type Highlight = ExpensePartsFragment["receiptHighlights"][number];

type Props = {
  expenseId: string;
  highlights: readonly Highlight[];
  /** The field being edited: its box stands out. */
  focused: ExpenseReceiptHighlightField | null;
};

/** The expense's first image receipt with a box round each value the reading took from it. */
export function ReceiptPreview({ expenseId, highlights, focused }: Props) {
  const { attachments } = useRecordAttachments("expenses.Expense", expenseId);
  const image = attachments.find(({ mimeType }) => mimeType.startsWith("image/"));
  if (!image) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
        {attachments.length > 0 ? t("newExpense.noPreview") : t("newExpense.receipt")}
      </p>
    );
  }
  // An image has one page, so only the first page's boxes fit it.
  const boxes = highlights.filter(
    ({ attachmentId, page }) => attachmentId === image.id && page === 0,
  );
  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-muted">
      <img src={image.url} alt={image.name} className="block w-full" />
      <svg
        aria-hidden
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 size-full"
      >
        {boxes.map(({ field, box: [x = 0, y = 0, width = 0, height = 0] }) => (
          <rect
            key={field}
            x={x}
            y={y}
            width={width}
            height={height}
            vectorEffect="non-scaling-stroke"
            className={
              field === focused
                ? "fill-primary/25 stroke-primary stroke-2"
                : "fill-primary/10 stroke-primary/60 stroke-1"
            }
          />
        ))}
      </svg>
    </div>
  );
}

/** The receipt field of the focused row, from its `data-receipt-field`, for `ReceiptPreview`. */
export function useFocusedReceiptField() {
  const [focused, setFocused] = useState<ExpenseReceiptHighlightField | null>(null);
  const onFocusCapture = (event: FocusEvent<HTMLElement>) => {
    const row = event.target.closest<HTMLElement>("[data-receipt-field]");
    setFocused((row?.dataset.receiptField as ExpenseReceiptHighlightField | undefined) ?? null);
  };
  return { focused, onFocusCapture };
}
