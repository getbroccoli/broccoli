import type { Tx } from "../db";
import type { SecurityContext } from "../security";
import type { ReceiptReadInput } from "../receiptReading";

/** Reading receipts attached to records with Broccoli AI, once the workspace allows it. */
export interface Files {
  /**
   * Validates the attachment and the category names, then queues `files.readReceipt` in `tx` as the
   * system when receipt reading is available and allowed. Returns whether it queued the job; false
   * queues nothing. Refuses an unknown attachment or invalid category names with INVALID_INPUT.
   */
  readReceipt(tx: Tx, input: ReceiptReadInput): Promise<boolean>;
  /**
   * Whether this workspace can read receipts and its owner has turned receipt reading on. Any
   * caller may ask; the answer names the workspace, not the caller.
   */
  receiptReadingAvailable(ctx: SecurityContext): Promise<boolean>;
}
