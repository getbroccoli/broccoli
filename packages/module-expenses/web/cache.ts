import type { ApolloCache } from "@getbroccoli/web-sdk/data";

// Claim changes move rows between lists. Apollo refetches only mounted queries.
// Evicting the fields also refreshes closed lists when they next open.
const EXPENSE_READS = [
  "expenseClaims",
  "expenses",
  "expenseClaim",
  "expense",
  "myExpenses",
  "myExpenseClaims",
  "myExpenseTotals",
  "expenseClaimQuote",
] as const;

/** Submitting or withdrawing a claim also opens or cancels an approval task. */
export function forgetExpenseLists(
  cache: ApolloCache,
  change: "approval" | "finance" = "finance",
): void {
  cache.batch({
    update(current) {
      for (const fieldName of EXPENSE_READS) {
        current.evict({ id: "ROOT_QUERY", fieldName });
      }
      if (change === "approval") current.evict({ id: "ROOT_QUERY", fieldName: "myTasks" });
      current.gc();
    },
  });
}
