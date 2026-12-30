import type { ReceiptHighlight } from "@getbroccoli/sdk/files";

import type { StoredHighlight, StoredHighlights, StoredLine } from "../db";
import { type ItemBox, type LineBox, lineBoxesOf } from "../domain";

/** Where one field, or the line an item made, was read on one receipt, as fractions of its page. */
export type ReceiptHighlightView = (ReceiptHighlight | LineBox) & { attachmentId: string };

/** The stored places, without those of lines changed since the reading. */
export function receiptHighlightViews(
  stored: StoredHighlights | null,
  lines: readonly StoredLine[],
  currency: string,
): ReceiptHighlightView[] {
  if (!stored) return [];
  const { attachmentId, highlights } = stored;
  const fields = highlights.filter((highlight) => !isItemBox(highlight));
  const boxes = lineBoxesOf(highlights.filter(isItemBox), lines, currency);
  return [...fields, ...boxes].map((highlight) => ({ ...highlight, attachmentId }));
}

function isItemBox(highlight: StoredHighlight): highlight is ItemBox {
  return highlight.field === "item";
}
