import type { SecurityContext } from "@getbroccoli/sdk/security";
import { SYSTEM } from "@getbroccoli/api/testing";

import type { expensesServices } from "./services";

type Services = ReturnType<typeof expensesServices>;

/** The id of the seeded category with this name. */
export async function categoryId(services: Services, name: string): Promise<string> {
  const categories = await services.categories.listCategories(SYSTEM);
  return categories.find((category) => category.name === name)!.id;
}

/** A not-claimed expense of one Meals line at `amount`, as the employee records it. */
export async function recordMeal(
  services: Services,
  ctx: SecurityContext,
  { amount = "30.00", merchant = "Pret" }: { amount?: string; merchant?: string } = {},
) {
  return services.expenses.createExpense(ctx, {
    spendDate: "2026-12-10",
    merchant,
    description: null,
    lines: [
      {
        categoryId: await categoryId(services, "Meals"),
        description: null,
        amount,
        vatRate: "standard_20",
      },
    ],
  });
}

/** Aisha's four expenses from the Leeds client visit, in this order; £214.60 together. */
export async function recordLeedsVisit(services: Services, ctx: SecurityContext) {
  const expenses = [];
  for (const [merchant, amount] of [
    ["LNER", "92.00"],
    ["Premier Inn", "64.40"],
    ["Pret", "30.00"],
    ["Taxi", "28.20"],
  ] as const) {
    expenses.push(await recordMeal(services, ctx, { merchant, amount }));
  }
  return expenses.map(({ id }) => id);
}

/** Approves every item but the last, which is rejected with this reason. */
/** Approves every item but the last, which is rejected for this reason. */
export function rejectLast(count: number, reason: string) {
  return decideEach(count, (position) =>
    position === count ? { code: "rejected", comment: reason } : { code: "approved" },
  );
}

/** The same decision on every item. */
export function decideAll(count: number, code: "approved" | "rejected", comment?: string) {
  return decideEach(count, () => ({ code, comment }));
}

function decideEach(
  count: number,
  decide: (position: number) => { code: "approved" | "rejected"; comment?: string },
) {
  return Array.from({ length: count }, (_, index) => ({
    position: index + 1,
    ...decide(index + 1),
  }));
}
