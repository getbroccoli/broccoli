import type { ReceiptReading } from "@getbroccoli/sdk/files";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  categoryId,
  decideAll,
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  recordMeal,
  test,
  attach,
  deliver,
  expenseOf,
  field,
  preparedScan,
  servicesWith,
  UNREAD_FIELDS,
} from "#test/support";

test("removing a receipt clears all its untouched items and order number", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const ids = await filledReceipt(services, employee, transact, itemisedMeal());
  const saved = await expenseOf(services, employee.ctx, ids.expenseId);
  expect(saved).toMatchObject({
    description: "A123",
    lines: [
      { description: "Lunch", amount: { minor: 999n } },
      { description: "Tea", amount: { minor: 141n } },
    ],
  });

  const removed = await services.expenses.syncReceipt(employee.ctx, { ...ids, removed: true });

  expect(removed).toMatchObject({ description: null, lines: [], total: null });
});

test("removing a receipt keeps edited descriptions and the reconciled VAT", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const ids = await filledReceipt(services, employee, transact, itemisedMeal());
  const meals = await categoryId(services, "Meals");
  const changed = {
    expenseId: ids.expenseId,
    spendDate: "2026-12-08",
    merchant: "Pret",
    description: "Team meal",
    lines: [
      { categoryId: meals, description: "Sandwich", amount: "9.99", vatRate: "standard_20" },
      { categoryId: meals, description: "Tea", amount: "1.41", vatRate: "standard_20" },
    ],
  } as const;
  await services.expenses.changeExpense(employee.ctx, changed);

  const removed = await services.expenses.syncReceipt(employee.ctx, { ...ids, removed: true });

  expect(removed).toMatchObject({
    description: "Team meal",
    lines: [{ description: "Sandwich" }, { description: "Tea" }],
    vat: { minor: 190n },
  });

  const resaved = await services.expenses.changeExpense(employee.ctx, {
    ...changed,
    merchant: "Cafe",
  });

  expect(resaved.vat?.minor).toBe(190n);
});

test("clears the fields a removed scanned attachment filled", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await filledReceipt(services, employee, transact);

  const removed = await services.expenses.syncReceipt(employee.ctx, {
    expenseId,
    attachmentId,
    removed: true,
  });

  expect(removed).toMatchObject({
    merchant: null,
    spendDate: null,
    total: null,
    vat: null,
    lines: [],
    foreign: null,
    receiptTotal: null,
    filledFromReceipt: [],
    readingReceipt: false,
  });
});

test("removing a foreign receipt without a rate clears its lines, so another file is read", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, reads } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const ids = await filledReceipt(services, employee, transact, { currency: field("EUR") });
  expect(await expenseOf(services, employee.ctx, ids.expenseId)).toMatchObject({
    unconverted: { total: { minor: 1_140n, currency: "EUR" } },
  });

  const removed = await services.expenses.syncReceipt(employee.ctx, { ...ids, removed: true });

  expect(removed).toMatchObject({
    spendDate: null,
    receiptTotal: null,
    unconverted: null,
    filledFromReceipt: [],
  });
  const next = await attach(services, transact, employee.ctx, ids.expenseId, "next receipt");
  await services.expenses.syncReceipt(employee.ctx, {
    expenseId: ids.expenseId,
    attachmentId: next.id,
    removed: false,
  });
  expect(reads.map(({ attachmentId }) => attachmentId)).toEqual([ids.attachmentId, next.id]);
});

test("clears them when the ids are written in capitals", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await filledReceipt(services, employee, transact);

  const removed = await services.expenses.syncReceipt(employee.ctx, {
    expenseId: expenseId.toUpperCase(),
    attachmentId: attachmentId.toUpperCase(),
    removed: true,
  });

  expect(removed).toMatchObject({ merchant: null, total: null, filledFromReceipt: [] });
});

test("reads a replacement receipt and keeps the description the person typed", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, reads } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await filledReceipt(services, employee, transact);
  await changePret(services, employee.ctx, expenseId, { description: "Client lunch" });
  await services.expenses.syncReceipt(employee.ctx, { expenseId, attachmentId, removed: true });
  const replacement = await attach(services, transact, employee.ctx, expenseId);

  const synced = await services.expenses.syncReceipt(employee.ctx, {
    expenseId,
    attachmentId: replacement.id,
    removed: false,
  });

  expect(reads).toHaveLength(2);
  expect(reads[1]?.attachmentId).toBe(replacement.id);
  expect(synced.readingReceipt).toBe(true);
  await deliver(services, transact, replacement.id, {
    status: "read",
    reading: pretReading({ receiptNumber: field("A123") }),
  });
  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    description: "Client lunch",
    merchant: "Pret",
  });
});

test("keeps a merchant the person changed when their receipt is removed", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, reads } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await filledReceipt(services, employee, transact);
  const changed = await changePret(services, employee.ctx, expenseId, { merchant: "Typed Cafe" });

  expect(changed.filledFromReceipt).not.toContain("merchant");
  const removed = await services.expenses.syncReceipt(employee.ctx, {
    expenseId,
    attachmentId,
    removed: true,
  });
  expect(removed.merchant).toBe("Typed Cafe");
  const replacement = await attach(services, transact, employee.ctx, expenseId);
  await services.expenses.syncReceipt(employee.ctx, {
    expenseId,
    attachmentId: replacement.id,
    removed: false,
  });
  expect(reads).toHaveLength(1);
});

test.for(["submitted", "approved"] as const)(
  "refuses to sync a receipt onto an expense %s in its claim",
  async (decision, { orm, seed, transact }) => {
    const { services, reads } = servicesWith(orm);
    const { employee, expenseId } = await claimedMeal(services, orm, seed, decision);
    const attachment = await attach(services, transact, employee.ctx, expenseId);

    await expect(
      services.expenses.syncReceipt(employee.ctx, {
        expenseId,
        attachmentId: attachment.id,
        removed: false,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(reads).toEqual([]);
    expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
      readingReceipt: false,
      filledFromReceipt: [],
    });
  },
);

type Services = ReturnType<typeof expensesServices>;
type Employee = Awaited<ReturnType<typeof expensesEmployee>>;
type ReceiptReadingPatch = Partial<ReceiptReading>;

function reading(overrides: ReceiptReadingPatch = {}): ReceiptReading {
  return { ...UNREAD_FIELDS, ...overrides };
}

function pretReading(overrides: ReceiptReadingPatch = {}): ReceiptReading {
  return reading({
    merchant: field("Pret"),
    date: field("2026-12-08"),
    total: field("11.40"),
    currency: field("GBP"),
    vatRate: field("20"),
    categoryName: field("Meals"),
    ...overrides,
  });
}

async function filledReceipt(
  services: Services,
  employee: Employee,
  transact: Transact,
  overrides: ReceiptReadingPatch = {},
) {
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);
  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: pretReading(overrides),
  });
  return { expenseId, attachmentId };
}

function changePret(
  services: Services,
  ctx: SecurityContext,
  expenseId: string,
  overrides: { merchant?: string; description?: string },
) {
  return categoryId(services, "Meals").then((meals) =>
    services.expenses.changeExpense(ctx, {
      expenseId,
      spendDate: "2026-12-08",
      merchant: overrides.merchant ?? "Pret",
      description: overrides.description ?? null,
      lines: [{ categoryId: meals, description: null, amount: "11.40", vatRate: "standard_20" }],
    }),
  );
}

type Seed = Parameters<typeof expensesEmployee>[1];

async function claimedMeal(
  services: Services,
  orm: Orm,
  seed: Seed,
  decision: "submitted" | "approved",
) {
  const { employee, manager } = await expensesTeam(orm, seed);
  const meal = await recordMeal(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [meal.id], title: null });
  if (decision === "approved") await approveClaim(services, manager.ctx);
  return { employee, expenseId: meal.id };
}

async function approveClaim(services: Services, managerCtx: SecurityContext) {
  const [task] = (await services.tasks.listMyTasks(managerCtx)).needsYou;
  await services.tasks.markDone(managerCtx, task!.id, {
    result: { items: decideAll(1, "approved"), comment: null },
  });
}

function itemisedMeal() {
  return {
    receiptNumber: field("A123"),
    vatAmount: field("1.90"),
    items: {
      confidence: 1,
      value: [
        { description: "Lunch", amount: "9.99" },
        { description: "Tea", amount: "1.41" },
      ],
    },
  };
}
