import { PAYMENT_METHODS, type PaymentMethod } from "../domain";

/**
 * Where an expense stands: free to change, waiting in a claim, approved in it, or rejected out of
 * it and free to change again.
 */
export const EXPENSE_STATUSES = ["not_claimed", "submitted", "approved", "rejected"] as const;

export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

/** Where a claim stands: waiting, withdrawn, to pay, closed with nothing to pay, or paid. */
export const CLAIM_STATUSES = ["submitted", "withdrawn", "to_pay", "closed", "paid"] as const;

export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export { PAYMENT_METHODS, type PaymentMethod };
