import { expect, test } from "#test/support";

import { expenseRecordType } from "./expenseRecordType";

test.for([
  { status: "not_claimed", kept: false },
  { status: "rejected", kept: false },
  { status: "submitted", kept: true },
  // Paying a claim leaves its expenses approved, so this covers paid ones too.
  { status: "approved", kept: true },
])("keeps the receipts of a $status expense: $kept", ({ status, kept }, { orm }) => {
  const reason = expenseRecordType(orm).keepAttachments?.({ status });

  expect(reason !== null).toBe(kept);
});
