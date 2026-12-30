import { sql } from "@getbroccoli/sdk/db";
import { parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  categoryId,
  decideAll,
  expect,
  expensesEmployee,
  expensesServices,
  financeEmployee,
  recordMeal,
  recordMileage,
  test,
} from "#test/support";

type Services = ReturnType<typeof expensesServices>;

test("exports every line of the chosen claims with net, VAT, gross and the ledger code", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const aisha = await expensesEmployee(orm, seed, { firstName: "Aisha", lastName: "Begum" });
  const sam = await expensesEmployee(orm, seed, { firstName: "Sam", lastName: "Carter" });
  const meals = await categoryId(services, "Meals");
  // A ledger code is the point of this export. The category has no limit.
  await services.categories.changeCategory(ADMIN, {
    id: meals,
    name: "Meals",
    ledgerCode: "6400",
    active: true,
    limitAmountMinor: null,
    limitBasis: null,
    limitAction: null,
  });
  // This claim has no file. The export is not about the receipt rule.
  await allowClaimsWithoutAReceipt(services);
  const claim = await services.claims.claimExpenses(aisha.ctx, {
    expenseIds: [
      (
        await services.expenses.createExpense(aisha.ctx, {
          spendDate: "2026-12-10",
          merchant: "Pret",
          description: null,
          lines: [
            { categoryId: meals, description: "Lunch", amount: "12.00", vatRate: "standard_20" },
            { categoryId: meals, description: "Coffee", amount: "3.60", vatRate: "standard_20" },
          ],
        })
      ).id,
    ],
    title: "Leeds client visit",
  });
  await services.claims.claimExpenses(sam.ctx, {
    expenseIds: [(await recordMeal(services, sam.ctx, { merchant: "Taxi" })).id],
    title: "Sam's taxi",
  });

  const lines = await exportedLines(services, finance.ctx, [claim.id]);

  expect(lines).toMatchObject([
    {
      "Claim id": claim.id,
      Description: "Lunch",
      "Ledger code": "6400",
      Net: "10.00",
      VAT: "2.00",
      Gross: "12.00",
    },
    {
      "Claim id": claim.id,
      Description: "Coffee",
      "Ledger code": "6400",
      Net: "3.00",
      VAT: "0.60",
      Gross: "3.60",
    },
  ]);
});

test("keeps a mileage line's miles and an empty ledger code, and a paid claim's date, method and reference", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed, { firstName: "Aisha", lastName: "Begum" });
  const manager = await expensesEmployee(orm, seed, { firstName: "Rachel", lastName: "Doyle" });
  await seed.manager(employee.id, manager.id);
  const mileage = await recordMileage(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [mileage.id],
    title: "York",
  });
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;
  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: decideAll(1, "approved"), comment: null },
  });
  const today = todayInLondon();
  await services.payouts.markPaid(
    finance.ctx,
    { claimIds: [claim.id], paidOn: today, method: "payroll", reference: "DEC-26" },
    parseCalendarDate(today)!,
  );

  const lines = await exportedLines(services, finance.ctx, [claim.id]);

  expect(lines).toMatchObject([
    {
      Employee: "Aisha Begum",
      Category: "Mileage",
      "Ledger code": "",
      Miles: "10.0",
      "Paid date": today,
      "Payment method": "Payroll",
      "Payment reference": "DEC-26",
    },
  ]);
});

test("prints a foreign dinner's original amount, currency, rate and source", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  await orm.execute(
    sql`insert into exchange_rates (currency, date, per_eur) values ('GBP', '2026-12-08', '0.8624000000')`,
  );
  const meals = await categoryId(services, "Meals");
  // A foreign dinner has no file. The export is not about the receipt rule.
  await allowClaimsWithoutAReceipt(services);
  const expense = await services.expenses.createExpense(employee.ctx, {
    spendDate: "2026-12-08",
    merchant: "Dinner",
    description: null,
    foreign: { currency: "EUR", source: "ecb_daily" },
    lines: [{ categoryId: meals, description: null, original: "50.00", vatRate: "standard_20" }],
  });
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expense.id],
    title: "Paris",
  });

  const lines = await exportedLines(services, finance.ctx, [claim.id]);

  expect(lines).toMatchObject([
    {
      Gross: "43.12",
      Currency: "GBP",
      "Original amount": "50.00",
      "Original currency": "EUR",
      Rate: "0.8624000000",
      "Rate source": "ECB daily",
    },
  ]);
});

test("exports a per diem line with the Per diem category", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  const expense = await services.expenses.createPerDiem(employee.ctx, {
    description: "Client visit",
    leaveAt: "2026-12-08T07:30",
    returnAt: "2026-12-08T21:15",
    placeId: null,
    meals: [],
  });
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expense.id],
    title: "Client visit",
  });

  const lines = await exportedLines(services, finance.ctx, [claim.id]);

  expect(lines).toMatchObject([{ Category: "Per diem" }]);
});

/** These claims have no receipt. The default £0 rule would refuse them. */
async function allowClaimsWithoutAReceipt(services: Services) {
  await services.settings.update(ADMIN, {
    vatRegistered: true,
    receiptRequiredAbove: "100000.00",
    maxSpendAgeDays: 90,
  });
}

async function exportedLines(services: Services, ctx: SecurityContext, claimIds: string[]) {
  const { rows } = await services.recordExports["expenses.lines"]!.write(ctx, claimIds, {});
  return rows;
}
