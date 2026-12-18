import DataLoader from "dataloader";
import type { PerRequest } from "@getbroccoli/sdk/graphql";

import type {
  CategoryService,
  ClaimService,
  ClaimView,
  ExpenseCategory,
  ExpenseCheckService,
  ExpenseService,
  ExpenseView,
} from "../app";

/** Per-request DataLoaders, so a list reads its categories, expenses and claims in one query each. */
export function expenseLoaders({
  categories,
  expenses,
  claims,
  checks,
  perRequest,
}: {
  categories: CategoryService;
  expenses: ExpenseService;
  claims: ClaimService;
  checks: ExpenseCheckService;
  perRequest: PerRequest;
}) {
  return perRequest((context) => {
    const ctx = context.getActor();
    let currency: Promise<string> | undefined;
    return {
      currency: () => (currency ??= expenses.readCurrency(ctx)),
      warnings: new DataLoader(async (ids: readonly string[]) => {
        const found = await checks.warningsFor(ctx, ids);
        return ids.map((id) =>
          (found.get(id) ?? []).map((warning) => ({
            text: warning.text,
            blocks: warning.reason !== null,
          })),
        );
      }),
      categories: new DataLoader<string, ExpenseCategory | null>(async (ids) => {
        const byId = new Map((await categories.listCategories(ctx)).map((c) => [c.id, c]));
        return ids.map((id) => byId.get(id) ?? null);
      }),
      expenses: new DataLoader<string, ExpenseView | null>(async (ids) => {
        const read = await expenses.readExpenses(ctx, ids);
        return ids.map((id) => read.get(id) ?? null);
      }),
      claims: new DataLoader<string, ClaimView | null>(async (ids) => {
        const read = await claims.readClaims(ctx, ids);
        return ids.map((id) => read.get(id) ?? null);
      }),
      claimExpenses: new DataLoader<string, ExpenseView[]>(async (ids) => {
        const read = await expenses.readClaimExpenses(ctx, ids);
        return ids.map((id) => read.get(id) ?? []);
      }),
    };
  });
}
