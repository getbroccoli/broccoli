import type { ApolloCache } from "@getbroccoli/web-sdk/data";

/**
 * Claim and expense reads. Mark paid, Undo paid and Send back change which rows belong in each
 * list. Those lists are often unmounted, and Apollo refetches only mounted queries, so the next
 * visit would show the old cache. Dropping the fields makes that visit read them again.
 */
const EXPENSE_READS = [
  "expenseClaims",
  "expenses",
  "expenseClaim",
  "expense",
  "myExpenses",
  "myExpenseClaims",
] as const;

/** Drops cached claim and expense lists and pages after Finance changes one. */
export function forgetExpenseLists(cache: ApolloCache): void {
  cache.batch({
    update(current) {
      for (const fieldName of EXPENSE_READS) {
        current.evict({ id: "ROOT_QUERY", fieldName });
      }
      current.gc();
    },
  });
}
