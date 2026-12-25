import { expect, test } from "#test/support";

import { expenseRecordType } from "./expenseRecordType";

const KEPT = "Files can’t be deleted while the expense is in a claim. You can still add files.";

test.for([
  { status: "not_claimed", reason: null },
  { status: "rejected", reason: null },
  { status: "submitted", reason: KEPT },
  // Paying a claim leaves its expenses approved, so this covers paid ones too.
  { status: "approved", reason: KEPT },
])("keeps the receipts of a $status expense: $reason", ({ status, reason }, { orm }) => {
  expect(expenseRecordType(orm).keepAttachments?.({ status })).toBe(reason);
});
