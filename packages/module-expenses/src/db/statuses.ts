/**
 * Where an expense stands: free to change, waiting in a claim, approved in it, or rejected out of
 * it and free to change again.
 */
export const EXPENSE_STATUSES = ["not_claimed", "submitted", "approved", "rejected"] as const;

export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

/** Where a claim stands: waiting for its decision, withdrawn, to pay, or closed with nothing to pay. */
export const CLAIM_STATUSES = ["submitted", "withdrawn", "to_pay", "closed"] as const;

export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
