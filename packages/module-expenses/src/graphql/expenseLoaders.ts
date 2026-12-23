import DataLoader from "dataloader";
import type { PerRequest } from "@getbroccoli/sdk/graphql";
import type { OpenTaskHolder, Tasks } from "@getbroccoli/sdk/tasks";

import {
  CLAIM_RECORD_TYPE,
  type CategoryService,
  type ClaimService,
  type ClaimView,
  type ExpenseCategory,
  type ExpenseCheckService,
  type ExpenseService,
  type ExpenseView,
} from "../app";
import type { ExpenseCheck, ExpenseCheckCode } from "../domain";

/** Per-request DataLoaders, so a list reads its categories, expenses and claims in one query each. */
export function expenseLoaders({
  categories,
  expenses,
  claims,
  checks,
  tasks,
  perRequest,
}: {
  categories: CategoryService;
  expenses: ExpenseService;
  claims: ClaimService;
  checks: ExpenseCheckService;
  tasks: Tasks;
  perRequest: PerRequest;
}) {
  return perRequest((context) => {
    const ctx = context.getActor();
    let currency: Promise<string> | undefined;
    return {
      currency: () => (currency ??= expenses.readCurrency(ctx)),
      warnings: new DataLoader(async (ids: readonly string[]) => {
        const found = await checks.warningsFor(ctx, ids);
        return ids.map((id) => (found.get(id) ?? []).map(warningOf));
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
      claimHolders: new DataLoader<string, OpenTaskHolder | null>(async (ids) => {
        const holders = await tasks.listOpenTaskHolders(ctx, CLAIM_RECORD_TYPE, ids);
        return ids.map((id) => holders.get(id) ?? null);
      }),
      claimExpenses: new DataLoader<string, ExpenseView[]>(async (ids) => {
        const read = await expenses.readClaimExpenses(ctx, ids);
        return ids.map((id) => read.get(id) ?? []);
      }),
    };
  });
}

function warningOf({ code, text, reason }: ExpenseCheck) {
  return {
    code: code.toUpperCase() as Uppercase<ExpenseCheckCode>,
    text,
    blocks: reason !== null,
  };
}
