import { ADMIN, expect, expensesEmployee, expensesServices, test } from "#test/support";

test("settings start as VAT on, a receipt always required, and 90 days", async ({ orm }) => {
  const { settings } = expensesServices(orm);

  expect(await settings.read(ADMIN)).toEqual({
    vatRegistered: true,
    receiptRequiredAbove: { minor: 0n, currency: "GBP" },
    maxSpendAgeDays: 90,
  });
});

test("an admin changes the options and an employee cannot", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  await expect(
    services.settings.update(employee.ctx, {
      vatRegistered: false,
      receiptRequiredAbove: "10.00",
      maxSpendAgeDays: 30,
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  expect(
    await services.settings.update(ADMIN, {
      vatRegistered: false,
      receiptRequiredAbove: "10.00",
      maxSpendAgeDays: 30,
    }),
  ).toEqual({
    vatRegistered: false,
    receiptRequiredAbove: { minor: 1000n, currency: "GBP" },
    maxSpendAgeDays: 30,
  });
});

test("refuses a partial category limit and a zero amount", async ({ orm }) => {
  const { categories } = expensesServices(orm);
  const meals = (await categories.listCategories(ADMIN)).find(
    (category) => category.name === "Meals",
  )!;

  await expect(
    categories.changeCategory(ADMIN, { ...meals, limitAmountMinor: 2500n }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  await expect(
    categories.changeCategory(ADMIN, {
      ...meals,
      limitAmountMinor: 0n,
      limitBasis: "per_day",
      limitAction: "block",
    }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  expect(
    (await categories.listCategories(ADMIN)).find((category) => category.id === meals.id),
  ).toMatchObject({
    limitAmountMinor: null,
    limitBasis: null,
    limitAction: null,
  });
});

test("renaming a category keeps its limit", async ({ orm }) => {
  const { categories } = expensesServices(orm);
  const meals = await categories.addCategory(ADMIN, {
    name: "Team meals",
    ledgerCode: null,
    limitAmountMinor: 2500n,
    limitBasis: "per_day",
    limitAction: "warn",
  });

  const renamed = await categories.changeCategory(ADMIN, {
    id: meals.id.toUpperCase(),
    name: "Food",
    ledgerCode: null,
    active: true,
  });

  expect(renamed).toEqual({ ...meals, name: "Food" });
});

test("an admin sets a category limit and clears it", async ({ orm }) => {
  const { categories } = expensesServices(orm);
  const meals = (await categories.listCategories(ADMIN)).find(
    (category) => category.name === "Meals",
  )!;

  const saved = await categories.changeCategory(ADMIN, {
    ...meals,
    limitAmountMinor: 2500n,
    limitBasis: "per_day",
    limitAction: "warn",
  });
  expect(saved).toMatchObject({
    limitAmountMinor: 2500n,
    limitBasis: "per_day",
    limitAction: "warn",
  });

  const cleared = await categories.changeCategory(ADMIN, {
    ...saved,
    limitAmountMinor: null,
    limitBasis: null,
    limitAction: null,
  });
  expect(cleared).toMatchObject({ limitAmountMinor: null, limitBasis: null, limitAction: null });
});
