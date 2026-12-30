import type { ReceiptItemHighlight } from "@getbroccoli/sdk/files";

import { type ReceiptFillLine } from "./receiptFill";

/** Where an item is printed, kept with what its line said when the receipt filled it. */
export interface ItemBox extends BoxedText {
  field: "item";
  page: number;
  box: ReceiptItemHighlight["box"];
}

/** Where the line at `line`, counted from 1, is printed. */
export type LineBox = Pick<ItemBox, "field" | "page" | "box"> & { line: number };

/** The boxes of the items that became lines. An item left out of the lines loses its box. */
export function itemBoxesOf(
  highlights: readonly ReceiptItemHighlight[],
  lines: readonly (LineAmount & Pick<ReceiptFillLine, "item">)[],
  companyCurrency: string,
): ItemBox[] {
  return lines.flatMap((line) => {
    const found = highlights.find(({ item }) => item === line.item);
    if (!found) return [];
    const { page, box } = found;
    return [{ field: "item", ...boxedText(line, companyCurrency), page, box }];
  });
}

/** The boxes of the lines that still say what the receipt said. Equal lines take theirs in order. */
export function lineBoxesOf(
  boxes: readonly ItemBox[],
  lines: readonly (LineAmount & { position: number })[],
  companyCurrency: string,
): LineBox[] {
  const unused = [...boxes];
  return lines.flatMap(({ position, ...line }) => {
    const text = boxedText(line, companyCurrency);
    const at = unused.findIndex((box) => sameText(box, text));
    if (at < 0) return [];
    const [{ field, page, box }] = unused.splice(at, 1) as [ItemBox];
    return [{ field, line: position, page, box }];
  });
}

type LineAmount = Pick<
  ReceiptFillLine,
  "description" | "amountMinor" | "originalMinor" | "originalCurrency"
>;

/** `minor` is text because the boxes are stored as JSON. */
interface BoxedText {
  description: string | null;
  minor: string;
  currency: string;
}

/** The amount as printed, so another exchange rate changes nothing here. */
function boxedText(line: LineAmount, companyCurrency: string): BoxedText {
  return {
    description: line.description,
    minor: String(line.originalMinor ?? line.amountMinor),
    currency: line.originalCurrency ?? companyCurrency,
  };
}

function sameText(one: BoxedText, other: BoxedText): boolean {
  return (
    one.description === other.description &&
    one.minor === other.minor &&
    one.currency === other.currency
  );
}
