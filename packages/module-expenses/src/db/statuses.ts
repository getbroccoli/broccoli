/** Where an expense stands: free to change, or waiting in a claim. */
export const EXPENSE_STATUSES = ["not_claimed", "submitted"] as const;

export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

/** Where a claim stands. */
export const CLAIM_STATUSES = ["submitted", "withdrawn"] as const;

export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
