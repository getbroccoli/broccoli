import type { BeforeCommitHandler, Tx } from "@getbroccoli/sdk/db";
import type { DomainEvent } from "@getbroccoli/sdk/events";

import { receiptScanRepository } from "../db";
import { announceExpense } from "./announceChange";
import { applyReceiptReads } from "./applyReceiptRead";
import { moveClaimsToNewManager } from "./claimApproval";
import type { ExpensesDependencies } from "./dependencies";
import { finishClaimApprovals } from "./finishClaimApproval";

/** A claim's expenses are decided, and a receipt reading applied, before that transaction commits. */
export function finishBeforeCommit(deps: ExpensesDependencies): BeforeCommitHandler {
  return async (tx, events) => {
    await finishClaimApprovals(deps)(tx, events);
    await moveClaimsToNewManager(deps)(tx, events);
    await applyReceiptReads(deps)(tx, events);
    await announceReadReceipts(tx, events);
  };
}

/** A finished reading fills its expense, or stops it showing as being read. */
async function announceReadReceipts(tx: Tx, events: readonly DomainEvent[]): Promise<void> {
  for (const event of events) {
    if (event.type !== "files.receipt_read") continue;
    const scan = await receiptScanRepository(tx).findByAttachment(event.payload.attachmentId);
    if (scan) announceExpense(tx, scan.expenseId);
  }
}
