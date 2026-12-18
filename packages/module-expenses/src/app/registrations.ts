// What this module adds to core's shared registries.

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    /** A person's expense; the record id is the expense's. */
    "expenses.Expense": true;
    /** Expenses a person sent together to be paid back; the record id is the claim's. */
    "expenses.Claim": true;
  }
}

declare module "@getbroccoli/sdk/security" {
  interface PermissionObjects {
    /** An expense; its subject is its employee. */
    "expenses.expense": true;
    /** A claim; its subject is its employee. */
    "expenses.claim": true;
  }
}

export {};
