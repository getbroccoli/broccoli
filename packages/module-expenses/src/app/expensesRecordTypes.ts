import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { CLAIM_RECORD_TYPE, claimRecordType } from "./claimRecordType";
import { EXPENSE_RECORD_TYPE, expenseRecordType } from "./expenseRecordType";

/** The record types expenses registers: expenses, and the claims approvals run on. */
export function expensesRecordTypes(orm: Orm): RecordTypeRegistry {
  return {
    [EXPENSE_RECORD_TYPE]: expenseRecordType(orm),
    [CLAIM_RECORD_TYPE]: claimRecordType(orm),
  };
}
