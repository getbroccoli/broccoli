import { FilePreview, useRecordAttachments } from "@getbroccoli/web-sdk/records";
import { type FocusEvent, useEffect, useRef, useState } from "react";

import type { ExpensePartsFragment } from "../__generated__/graphql";
import { t } from "../i18n";

import { boxNameOf, type ReceiptBoxName, strongBox } from "./receiptBoxes";

type Highlight = ExpensePartsFragment["receiptHighlights"][number];

type Props = {
  expenseId: string;
  highlights: readonly Highlight[];
  /** The field or line being edited: its box stands out. */
  focused: ReceiptBoxName | null;
  /** Boxes that still fit the editor's values; null draws every box. */
  boxFields: readonly ReceiptBoxName[] | null;
};

/** Files a browser shows, a PDF too; HEIC and HEIF upload fine but stay blank. */
export const previewable = ({ mimeType }: { mimeType: string }) =>
  mimeType === "application/pdf" || drawable(mimeType);

/** The receipt the reading took values from; an image has a box round each value still held. */
export function ReceiptPreview({ expenseId, highlights, focused, boxFields }: Props) {
  const { attachments } = useRecordAttachments("expenses.Expense", expenseId);
  const scroller = useRef<HTMLDivElement>(null);
  const held = highlights
    .map((highlight) => ({ ...highlight, name: boxNameOf(highlight) }))
    .filter(({ name }) => boxFields?.includes(name) ?? true);
  const strong = strongBox(
    focused,
    held.map(({ name }) => name),
  );
  useEffect(() => {
    const pane = scroller.current;
    const box = pane?.querySelector(`[data-box="${strong}"]`);
    if (!pane || !box) return;
    // Scroll only the preview: scrollIntoView would also scroll the dialog or page off the field.
    const [inner, outer] = [box.getBoundingClientRect(), pane.getBoundingClientRect()];
    if (inner.top < outer.top) pane.scrollTop += inner.top - outer.top;
    else if (inner.bottom > outer.bottom) pane.scrollTop += inner.bottom - outer.bottom;
  }, [strong]);
  const shown = attachments.filter(previewable);
  const file =
    shown.find(({ id }) => highlights.some(({ attachmentId }) => attachmentId === id)) ??
    shown[0] ??
    attachments[0];
  if (!file) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
        {t("newExpense.receipt")}
      </p>
    );
  }
  if (!drawable(file.mimeType)) {
    return (
      <div className="flex aspect-[1/1.414] max-h-[35vh] flex-col overflow-hidden rounded-xl border border-border md:max-h-[60vh]">
        {/* Chrome's PDF thumbnails would take half of this narrow pane; FitH fits a page to its width. */}
        <FilePreview {...file} url={`${file.url}#toolbar=0&navpanes=0&view=FitH`} />
      </div>
    );
  }
  // An image has one page, so only the first page's boxes fit it.
  const boxes = held.filter(({ attachmentId, page }) => attachmentId === file.id && page === 0);
  return (
    <div
      ref={scroller}
      className="max-h-[60vh] overflow-auto rounded-xl border border-border bg-muted md:sticky md:top-0 md:max-h-[80vh] md:self-start"
    >
      <div className="relative">
        <img src={file.url} alt={file.name} className="block w-full" />
        <svg
          aria-hidden
          viewBox="0 0 1 1"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 size-full"
        >
          {boxes.map(({ name, box: [x = 0, y = 0, width = 0, height = 0] }) => (
            <rect
              key={name}
              data-box={name}
              x={x}
              y={y}
              width={width}
              height={height}
              vectorEffect="non-scaling-stroke"
              className={
                name === strong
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

/** The focused row's box (its `data-receipt-field`) and the boxes still held, for `ReceiptPreview`. */
export function useFocusedReceiptField() {
  const [focused, setFocused] = useState<ReceiptBoxName | null>(null);
  const [boxFields, setBoxFields] = useState<readonly ReceiptBoxName[] | null>(null);
  const onFocusCapture = (event: FocusEvent<HTMLElement>) => {
    const row = event.target.closest<HTMLElement>("[data-receipt-field]");
    setFocused((row?.dataset.receiptField as ReceiptBoxName | undefined) ?? null);
  };
  return { focused, onFocusCapture, boxFields, setBoxFields };
}

/** Types browsers draw in an img. */
function drawable(mimeType: string) {
  return mimeType.startsWith("image/") && !/hei[cf]/i.test(mimeType);
}
