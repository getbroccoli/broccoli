import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  expect,
  expensesEmployee,
  expensesServices,
  recordMeal,
  recordMileage,
  test,
} from "#test/support";

import { expenseNames } from "./expenseNames";

type Services = ReturnType<typeof expensesServices>;

interface NamedExpense {
  expense: string;
  name: string;
  record: (services: Services, ctx: SecurityContext) => Promise<{ id: string }>;
}

const TRIP = {
  leaveAt: "2026-12-08T06:10",
  returnAt: "2026-12-10T06:10",
  placeId: null,
  meals: [],
};

test.for<NamedExpense>([
  {
    expense: "a receipt",
    name: "LNER",
    record: (services, ctx) => recordMeal(services, ctx, { merchant: "LNER" }),
  },
  {
    expense: "a receipt nobody filled in yet",
    name: "Expense",
    record: ({ expenses }, ctx) => expenses.prepareReceipt(ctx),
  },
  {
    expense: "a journey",
    name: "Mileage · 9,880 miles to York",
    record: (services, ctx) => recordMileage(services, ctx, { miles: "9880.0" }),
  },
  {
    expense: "a return journey",
    name: "Mileage · 38.5 miles to York and back",
    record: (services, ctx) => recordMileage(services, ctx, { miles: "38.5", returnJourney: true }),
  },
  {
    expense: "a per diem",
    name: "Per diem · Client visit",
    record: ({ expenses }, ctx) =>
      expenses.createPerDiem(ctx, { ...TRIP, description: "Client visit" }),
  },
  {
    expense: "a per diem without a description",
    name: "Per diem",
    record: ({ expenses }, ctx) => expenses.createPerDiem(ctx, { ...TRIP, description: null }),
  },
])("calls $expense “$name”", async ({ name, record }, { orm, seed }) => {
  const employee = await expensesEmployee(orm, seed);
  const expense = await record(expensesServices(orm), employee.ctx);

  expect((await expenseNames(orm, [expense])).get(expense.id)).toBe(name);
});
