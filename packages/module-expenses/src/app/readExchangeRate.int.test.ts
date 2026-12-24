import { sql } from "@getbroccoli/sdk/db";

import { expect, expensesEmployee, expensesServices, test } from "#test/support";

test("reads the rate into the expense's currency, or the company's when none is named", async ({
  orm,
  seed,
}) => {
  await orm.execute(sql`
    insert into exchange_rates (currency, date, per_eur) values ('GBP', '2026-12-08', '0.8000000000')
  `);
  const employee = await expensesEmployee(orm, seed);
  const { expenses } = expensesServices(orm, undefined, { currency: "EUR" });
  const asked = { currency: "EUR", on: "2026-12-08" };

  const intoPounds = await expenses.readExchangeRate(employee.ctx, { ...asked, into: "GBP" });
  const intoCompany = await expenses.readExchangeRate(employee.ctx, asked);

  expect(Number(intoPounds?.rate)).toBe(0.8);
  expect(Number(intoCompany?.rate)).toBe(1);
});
