import { SYSTEM } from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createExpenseAgentToolService } from "../../src/agent";
import { EXPENSE_RECORD_TYPE, type ExpenseInput } from "../../src/app";
import type { LimitAction, LimitBasis } from "../../src/domain";
import { ADMIN } from "./securityContexts";
import { expensesServices } from "./services";

type Services = ReturnType<typeof expensesServices>;

/** The agent tool service on this database, wired like the module. */
export async function expenseAgentTools(orm: Orm) {
  const services = expensesServices(orm);
  // A meal with no file is over the default £0 receipt rule. These tests cover the tools.
  await services.settings.update(ADMIN, {
    vatRegistered: true,
    receiptRequiredAbove: "100000.00",
    maxSpendAgeDays: 90,
  });
  return {
    services,
    tools: createExpenseAgentToolService({
      expenses: services.expenses,
      claims: services.claims,
      records: services.records,
      categories: services.categories,
    }),
  };
}

/** One Meals line, as an agent tool records it. */
export async function mealInput(
  services: Services,
  spendDate: string,
  merchant = "Pret",
): Promise<ExpenseInput> {
  return {
    spendDate,
    merchant,
    description: null,
    lines: [
      {
        categoryId: await categoryId(services, "Meals"),
        description: null,
        amount: "4.20",
        vatRate: "standard_20",
      },
    ],
  };
}

/** The id of the seeded category with this name. */
export async function categoryId(services: Services, name: string): Promise<string> {
  const categories = await services.categories.listCategories(SYSTEM);
  return categories.find((category) => category.name === name)!.id;
}

/** A not-claimed expense of one Meals line at `amount`, as the employee records it. */
export async function recordMeal(
  services: Services,
  ctx: SecurityContext,
  {
    amount = "30.00",
    merchant = "Pret",
    spendDate = "2026-12-10",
    people,
    receipt = true,
  }: {
    amount?: string;
    merchant?: string;
    spendDate?: string;
    people?: number;
    receipt?: boolean;
  } = {},
) {
  const expense = await services.expenses.createExpense(ctx, {
    spendDate,
    merchant,
    description: null,
    ...(people === undefined ? {} : { people }),
    lines: [
      {
        categoryId: await categoryId(services, "Meals"),
        description: null,
        amount,
        vatRate: "standard_20",
      },
    ],
  });
  if (receipt) {
    // Distinct bytes, so two meals are not the same file.
    await services.transact((tx) =>
      services.records.trusted(tx).addAttachment(ctx, {
        recordType: EXPENSE_RECORD_TYPE,
        recordId: expense.id,
        name: "receipt.txt",
        bytes: Buffer.from(expense.id),
      }),
    );
  }
  return expense;
}

/** Lets a test claim a spend older than the default 90 days, such as a previous tax year. */
export async function allowOldSpends(services: Services) {
  await services.settings.update(ADMIN, {
    vatRegistered: true,
    receiptRequiredAbove: "0.00",
    maxSpendAgeDays: 3650,
  });
}

/** Aisha's four expenses from the Leeds client visit, by spend date; £214.60 together. */
export async function recordLeedsVisit(services: Services, ctx: SecurityContext) {
  const expenses = [];
  for (const [merchant, amount, spendDate] of [
    ["LNER", "92.00", "2026-12-04"],
    ["Premier Inn", "64.40", "2026-12-05"],
    ["Pret", "30.00", "2026-12-05"],
    ["Taxi", "28.20", "2026-12-07"],
  ] as const) {
    expenses.push(await recordMeal(services, ctx, { merchant, amount, spendDate }));
  }
  return expenses.map(({ id }) => id);
}

/** The employee's one-expense claim, approved by their manager. */
export async function toPay(
  services: Services,
  employee: { ctx: SecurityContext },
  manager: { ctx: SecurityContext },
  title: string,
  amount: string,
) {
  const expense = await recordMeal(services, employee.ctx, { merchant: title, amount });
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expense.id],
    title,
  });
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;
  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: decideAll(1, "approved"), comment: null },
  });
  return { claimId: claim.id, expenseId: expense.id };
}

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

interface MileageInput {
  spendDate: string;
  origin: string;
  destination: string;
  returnJourney: boolean;
  miles: string;
  vehicle: "car_or_van" | "motorcycle" | "bicycle";
  passengers: number;
  purpose: string | null;
}

const MILEAGE_DEFAULTS: MileageInput = {
  spendDate: "2026-12-05",
  origin: "Leeds",
  destination: "York",
  returnJourney: false,
  miles: "10.0",
  vehicle: "car_or_van",
  passengers: 0,
  purpose: null,
};

/** A not-claimed mileage expense with the usual journey fields, overridden as the test says. */
export async function recordMileage(
  services: Services,
  ctx: SecurityContext,
  input: Partial<MileageInput> = {},
) {
  return services.expenses.createMileage(ctx, { ...MILEAGE_DEFAULTS, ...input });
}

/** Sets the seeded Meals category's limit, in minor units of the company currency. */
export async function setMealsLimit(
  services: Services,
  { amountMinor, basis, action }: { amountMinor: bigint; basis: LimitBasis; action: LimitAction },
) {
  const meals = (await services.categories.listCategories(ADMIN)).find(
    (category) => category.name === "Meals",
  )!;
  await services.categories.changeCategory(ADMIN, {
    ...meals,
    limitAmountMinor: amountMinor,
    limitBasis: basis,
    limitAction: action,
  });
}
