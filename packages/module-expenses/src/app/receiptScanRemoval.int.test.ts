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

test("queues the replacement attachment after a scanned attachment is removed", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, reads } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await filledReceipt(services, employee, transact);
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
  overrides: { merchant?: string },
) {
  return categoryId(services, "Meals").then((meals) =>
    services.expenses.changeExpense(ctx, {
      expenseId,
      spendDate: "2026-12-08",
      merchant: overrides.merchant ?? "Pret",
      description: null,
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
