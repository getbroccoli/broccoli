/** Why a receipt field or its items could not be read. */
export type ReceiptUnreadReason = "missing" | "illegible" | "unknown";

/** One value read from a receipt with its confidence, or why it could not be read. */
export type ReceiptField = { value: string; confidence: number } | { unread: ReceiptUnreadReason };

/** One line of a receipt. */
export interface ReceiptItem {
  description: string;
  amount: string;
}

/** The receipt's lines with their confidence, or why they could not be read. */
export type ReceiptItems =
  { value: ReceiptItem[]; confidence: number } | { unread: ReceiptUnreadReason };

/** A receipt field a reading can point at on the page. */
export type ReceiptHighlightField = "merchant" | "date" | "total" | "vat" | "currency";

/** Where a read value is printed: a page from 0, and `[x, y, width, height]` as fractions of it. */
export interface ReceiptHighlight {
  field: ReceiptHighlightField;
  page: number;
  box: [number, number, number, number];
}

/** Where one of the receipt's items is printed. `item` is its index in `items`, from 0. */
export interface ReceiptItemHighlight {
  item: number;
  page: number;
  box: [number, number, number, number];
}

/** What Broccoli AI read from one receipt: every field is present, unread ones say why. */
export interface ReceiptReading {
  merchant: ReceiptField;
  date: ReceiptField;
  total: ReceiptField;
  currency: ReceiptField;
  net: ReceiptField;
  vatAmount: ReceiptField;
  vatRate: ReceiptField;
  tip: ReceiptField;
  discount: ReceiptField;
  receiptNumber: ReceiptField;
  country: ReceiptField;
  categoryName: ReceiptField;
  items: ReceiptItems;
  /** Where some values are printed, when the reading found them. */
  highlights?: ReceiptHighlight[];
  /** Where some items are printed, when the reading found them. */
  itemHighlights?: ReceiptItemHighlight[];
}

/** Why receipt reading produced no reading. */
export type ReceiptReadFailureReason = "unavailable" | "refused" | "unreachable";

/** The outcome of reading one receipt: its reading, or why there is none. */
export type ReceiptReadResult =
  | { status: "read"; reading: ReceiptReading }
  | { status: "failed"; reason: ReceiptReadFailureReason };

/** What a caller asks to read: one attachment, optionally naming the categories to pick from. */
export interface ReceiptReadInput {
  attachmentId: string;
  categoryNames?: readonly string[];
}
