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
