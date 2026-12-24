import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { sql } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { ExpenseInput } from "./expenseInput";
import {
  ADMIN,
  categoryId,
  decideAll,
  expect,
  expensesServices,
  expensesTeam,
  financeEmployee,
  test,
  type TestSeed,
} from "#test/support";

type Services = ReturnType<typeof expensesServices>;

test("the lines, their VAT and the claim add up to what the card charged", async ({
  orm,
  seed,
}) => {
  const { services, employee } = await setUp(orm, seed);

  const expense = await recordCardCharge(services, employee.ctx, ["16.67", "16.67", "16.66"]);

  expect(expense.lines.map(({ amount }) => amount.minor)).toEqual([1333n, 1334n, 1333n]);
  expect(expense.lines.map(({ vat }) => vat.minor)).toEqual([222n, 222n, 222n]);
  expect(expense).toMatchObject({ total: { minor: 4000n }, vat: { minor: 666n } });
  const claim = await claimed(services, employee.ctx, expense.id);
  expect(claim.total).toEqual({ minor: 4000n, currency: "GBP" });
});

test("a line's category, description and VAT rate change no amounts", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed);
  const originals = ["16.67", "16.67", "16.66"];
  const expense = await recordCardCharge(services, employee.ctx, originals);
  const input = await cardCharge(services, originals);

  const changed = await services.expenses.changeExpense(employee.ctx, {
    ...input,
    expenseId: expense.id,
    lines: input.lines.map((line, index) =>
      index === 1 ? { ...line, description: "Wine", vatRate: "no_vat" } : line,
    ),
  });

  expect(changed.lines.map(({ amount }) => amount)).toEqual(
    expense.lines.map(({ amount }) => amount),
  );
});

test("refuses a refund line on a card receipt", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed);

  await expect(recordCardCharge(services, employee.ctx, ["60.00", "-10.00"])).rejects.toMatchObject(
    { code: "INVALID_INPUT" },
  );
});

test.for([
  { size: "small", spent: "200000000.01", chargedTotal: "0.01" },
  { size: "large", spent: "0.01", chargedTotal: "200000000.00" },
])(
  "refuses a card charge too $size to have a rate",
  async ({ spent, chargedTotal }, { orm, seed }) => {
    const { services, employee } = await setUp(orm, seed);
    const input = await cardCharge(services, [spent]);

    await expect(
      services.expenses.createExpense(employee.ctx, {
        ...input,
        foreign: { ...input.foreign!, chargedTotal },
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  },
);

test("refuses a typed rate too large to store", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed);
  const input = await cardCharge(services, ["10.00"]);

  await expect(
    services.expenses.createExpense(employee.ctx, {
      ...input,
      foreign: { currency: "EUR", source: "entered_rate", rate: "10000000000" },
    }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("amounts stored before the charge was shared stay the same once claimed, approved and paid", async ({
  orm,
  seed,
}) => {
  const { services, employee, manager } = await setUp(orm, seed);
  const finance = await financeEmployee(orm, seed);
  const { id } = await recordCardCharge(services, employee.ctx, ["16.67", "16.67", "16.66"]);
  await orm.execute(
    sql`update expense_lines set amount_minor = 1334 where expense_id = ${id} and position = 1`,
  );
  await orm.execute(sql`update expenses set total_minor = 4001 where id = ${id}`);
  const stored = async () =>
    (await services.expenses.readExpenses(employee.ctx, [id])).get(id)!.lines.map((l) => l.amount);
  const before = await stored();

  const claim = await claimed(services, employee.ctx, id);
  expect(claim.total.minor).toBe(4001n);

  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;
  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: decideAll(1, "approved"), comment: null },
  });

  const [paid] = await services.payouts.markPaid(
    finance.ctx,
    { claimIds: [claim.id], paidOn: "2026-12-16", method: "payroll", reference: null },
    parseCalendarDate("2026-12-18")!,
  );
  expect(paid).toMatchObject({ status: "paid", total: { minor: 4001n } });
  expect(await stored()).toEqual(before);
});

async function setUp(orm: Parameters<typeof expensesServices>[0], seed: TestSeed) {
  const services = expensesServices(orm);
  // These tests are about the amounts. A dinner is over the default £0 receipt rule.
  await services.settings.update(ADMIN, {
    vatRegistered: true,
    receiptRequiredAbove: "100000.00",
    maxSpendAgeDays: 90,
  });
  return { services, ...(await expensesTeam(orm, seed)) };
}

async function cardCharge(services: Services, originals: string[]): Promise<ExpenseInput> {
  const meals = await categoryId(services, "Meals");
  return {
    spendDate: "2026-12-08",
    merchant: "Dinner",
    description: null,
    foreign: { currency: "EUR", source: "card_statement", chargedTotal: "40.00" },
    lines: originals.map((original) => ({
      categoryId: meals,
      description: null,
      original,
      vatRate: "standard_20",
    })),
  };
}

async function recordCardCharge(services: Services, ctx: SecurityContext, originals: string[]) {
  return services.expenses.createExpense(ctx, await cardCharge(services, originals));
}

function claimed(services: Services, ctx: SecurityContext, expenseId: string) {
  return services.claims.claimExpenses(ctx, { expenseIds: [expenseId], title: null });
}
