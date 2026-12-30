import { invalidInput } from "@getbroccoli/sdk";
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
  type PayoutService,
  type SameReceipt,
  type SameReceiptService,
} from "../app";
import type { ExpenseCheck, ExpenseCheckCode } from "../domain";

/** Per-request DataLoaders, so a list reads its categories, expenses and claims in one query each. */
export function expenseLoaders({
  categories,
  expenses,
  claims,
  checks,
  tasks,
  payouts,
  sameReceipts,
  perRequest,
}: {
  categories: CategoryService;
  expenses: ExpenseService;
  claims: ClaimService;
  checks: ExpenseCheckService;
  tasks: Tasks;
  payouts: PayoutService;
  sameReceipts: SameReceiptService;
  perRequest: PerRequest;
}) {
  return perRequest((context) => {
    const ctx = context.getActor();
    let currency: Promise<string> | undefined;
    return {
      currency: () => (currency ??= expenses.readCurrency(ctx)),
      warnings: loaderOf(async (ids) => {
        const found = await checks.warningsFor(ctx, ids);
        return new Map([...found].map(([id, checked]) => [id, checked.map(warningOf)]));
      }, []),
      sameReceipts: loaderOf<SameReceipt[]>((ids) => sameReceipts.readSameReceipts(ctx, ids), []),
      categories: loaderOf<ExpenseCategory | null>(
        async () => new Map((await categories.listCategories(ctx)).map((c) => [c.id, c])),
        null,
      ),
      expenses: loaderOf<ExpenseView | null>((ids) => expenses.readExpenses(ctx, ids), null),
      claims: loaderOf<ClaimView | null>((ids) => claims.readClaims(ctx, ids), null),
      claimHolders: loaderOf<OpenTaskHolder | null>(
        (ids) => tasks.listOpenTaskHolders(ctx, CLAIM_RECORD_TYPE, ids),
        null,
      ),
      colleaguesWhoPay: loaderOf<string[] | null>(
        (ids) => payouts.readColleaguesWhoPay(ctx, ids),
        null,
      ),
      claimExpenses: loaderOf<ExpenseView[]>((ids) => expenses.readClaimExpenses(ctx, ids), []),
    };
  });
}

/** The most records one by-ids query reads, as many as core reads by id: a list asks for every row it shows. */
const MAX_IDS = 1_000;

/** The records among these ids the caller may read, in the order asked, each once. */
export async function readableByIds<Value>(
  loader: DataLoader<string, Value | null>,
  ids: readonly string[],
): Promise<Value[]> {
  if (ids.length > MAX_IDS) throw invalidInput([{ field: "ids", code: "too_many" }]);
  const asked = [...new Set(ids.map((id) => id.toLowerCase()))];
  const found = await Promise.all(asked.map((id) => loader.load(id)));
  return found.filter((value) => value !== null);
}

/** One batched read by id; an id it does not answer loads as `missing`. */
function loaderOf<Value>(
  read: (ids: readonly string[]) => Promise<ReadonlyMap<string, Value>>,
  missing: Value,
) {
  return new DataLoader<string, Value>(async (ids) => {
    const found = await read(ids);
    return ids.map((id) => found.get(id) ?? missing);
  });
}

function warningOf({ code, text, reason }: ExpenseCheck) {
  return {
    code: code.toUpperCase() as Uppercase<ExpenseCheckCode>,
    text,
    blocks: reason !== null,
  };
}
