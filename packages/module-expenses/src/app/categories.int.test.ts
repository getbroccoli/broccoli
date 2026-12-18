import { ADMIN, expect, expensesEmployee, expensesServices, test } from "#test/support";

test("lists the seeded UK categories by name", async ({ orm }) => {
  const { categories } = expensesServices(orm);

  const listed = await categories.listCategories(ADMIN);

  expect(listed.map(({ name }) => name)).toEqual([
    "Accommodation",
    "Client entertainment",
    "Equipment",
    "Meals",
    "Office supplies",
    "Other",
    "Phone and internet",
    "Subsistence",
    "Training",
    "Travel",
  ]);
});

test("an admin adds a category with a ledger code", async ({ orm }) => {
  const { categories } = expensesServices(orm);

  const added = await categories.addCategory(ADMIN, { name: " Parking ", ledgerCode: "7410" });

  expect(added).toMatchObject({ name: "Parking", ledgerCode: "7410", active: true });
  expect((await categories.listCategories(ADMIN)).map(({ name }) => name)).toContain("Parking");
});

test("refuses a category name already taken, whatever its case", async ({ orm }) => {
  const { categories } = expensesServices(orm);

  await expect(
    categories.addCategory(ADMIN, { name: "meals", ledgerCode: null }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
});

test("a retired category stays listed as not active", async ({ orm }) => {
  const { categories } = expensesServices(orm);
  const training = (await categories.listCategories(ADMIN)).find(
    ({ name }) => name === "Training",
  )!;

  await categories.changeCategory(ADMIN, { ...training, active: false });

  expect(
    (await categories.listCategories(ADMIN)).find(({ id }) => id === training.id),
  ).toMatchObject({ name: "Training", active: false });
});

test("an employee cannot add a category", async ({ orm, seed }) => {
  const { categories } = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  await expect(
    categories.addCategory(employee.ctx, { name: "Snacks", ledgerCode: null }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});
