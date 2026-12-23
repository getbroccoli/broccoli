import { useRecordAttachments } from "@getbroccoli/web-sdk/records";
import { type FocusEvent, useEffect, useRef, useState } from "react";

import type { ExpenseReceiptHighlightField, ExpensePartsFragment } from "../__generated__/graphql";
import { t } from "../i18n";

type Highlight = ExpensePartsFragment["receiptHighlights"][number];

type Props = {
  expenseId: string;
  highlights: readonly Highlight[];
  /** The field being edited: its box stands out. */
  focused: ExpenseReceiptHighlightField | null;
  /** Fields whose box still fits the editor's values; null draws every box. */
  boxFields: readonly ExpenseReceiptHighlightField[] | null;
};

/** Types browsers draw in an img; HEIC and HEIF upload fine but stay blank. */
export const drawable = (mimeType: string) =>
  mimeType.startsWith("image/") && !/hei[cf]/i.test(mimeType);

/** The image receipt the reading took values from, with a box round each value still held. */
export function ReceiptPreview({ expenseId, highlights, focused, boxFields }: Props) {
  const { attachments } = useRecordAttachments("expenses.Expense", expenseId);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const pane = scroller.current;
    const box = pane?.querySelector(`[data-box="${focused}"]`);
    if (!pane || !box) return;
    // Scroll only the preview: scrollIntoView would also scroll the dialog or page off the field.
    const [inner, outer] = [box.getBoundingClientRect(), pane.getBoundingClientRect()];
    if (inner.top < outer.top) pane.scrollTop += inner.top - outer.top;
    else if (inner.bottom > outer.bottom) pane.scrollTop += inner.bottom - outer.bottom;
  }, [focused]);
  const images = attachments.filter(({ mimeType }) => drawable(mimeType));
  const image =
    images.find(({ id }) => highlights.some(({ attachmentId }) => attachmentId === id)) ??
    images[0];
  if (!image) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
        {attachments.length > 0 ? t("newExpense.noPreview") : t("newExpense.receipt")}
      </p>
    );
  }
  // An image has one page, so only the first page's boxes fit it.
  const boxes = highlights.filter(
    ({ attachmentId, page, field }) =>
      attachmentId === image.id && page === 0 && (boxFields?.includes(field) ?? true),
  );
  return (
    <div
      ref={scroller}
      className="max-h-[60vh] overflow-auto rounded-xl border border-border bg-muted md:sticky md:top-0 md:max-h-[80vh] md:self-start"
    >
      <div className="relative">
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
              data-box={field}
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
    </div>
  );
}

/** The focused row's receipt field (its `data-receipt-field`) and the boxes still held, for `ReceiptPreview`. */
export function useFocusedReceiptField() {
  const [focused, setFocused] = useState<ExpenseReceiptHighlightField | null>(null);
  const [boxFields, setBoxFields] = useState<readonly ExpenseReceiptHighlightField[] | null>(null);
  const onFocusCapture = (event: FocusEvent<HTMLElement>) => {
    const row = event.target.closest<HTMLElement>("[data-receipt-field]");
    setFocused((row?.dataset.receiptField as ExpenseReceiptHighlightField | undefined) ?? null);
  };
  return { focused, onFocusCapture, boxFields, setBoxFields };
}
