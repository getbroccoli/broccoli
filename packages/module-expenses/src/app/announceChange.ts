import type { Tx } from "@getbroccoli/sdk/db";

import type { StoredExpense } from "../db";
import { CLAIM_RECORD_TYPE } from "./claimRecordType";
import { EXPENSE_RECORD_TYPE, expenseRecordValue } from "./expenseRecordType";

/** Has open lists read an expense again after a save that keeps no history line. */
export function announceExpense(tx: Tx, expenseId: string): void {
  tx.publish("records.changed", changeOf(EXPENSE_RECORD_TYPE, expenseId, "UPDATED"));
}

/** Has open lists read a claim again; a submitted or withdrawn one keeps its history on its expenses. */
export function announceClaim(tx: Tx, claimId: string, operation: "CREATED" | "UPDATED"): void {
  tx.publish("records.changed", changeOf(CLAIM_RECORD_TYPE, claimId, operation));
}

/** Has the lists of those who could read a deleted expense drop it: its row can't tell who anymore. */
export function announceDeletedExpense(tx: Tx, { id, employeeId, shared }: StoredExpense): void {
  tx.publish("records.changed", {
    ...changeOf(EXPENSE_RECORD_TYPE, id, "DELETED"),
    deletedRecordAccess: { subject: employeeId, record: expenseRecordValue(shared) },
  });
}

/** A change without history, so the record's own id stands for the line's. */
function changeOf(
  recordType: typeof EXPENSE_RECORD_TYPE | typeof CLAIM_RECORD_TYPE,
  recordId: string,
  operation: "CREATED" | "UPDATED" | "DELETED",
) {
  return {
    historyId: recordId,
    recordType,
    recordId,
    operation,
    fields: [],
    causeKind: "EDITED_DIRECTLY" as const,
    causeRef: null,
  };
}
