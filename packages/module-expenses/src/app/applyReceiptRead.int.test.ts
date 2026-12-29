import { sql, type Orm, type Transact } from "@getbroccoli/sdk/db";
import type { ReceiptReading, ReceiptReadResult } from "@getbroccoli/sdk/files";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  categoryId,
  decideAll,
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  test,
  deliver,
  expenseOf,
  field,
  preparedScan,
  servicesWith,
  UNREAD_FIELDS,
} from "#test/support";

test("stores and marks the fields a receipt reading fills", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

  await deliver(services, transact, attachmentId, { status: "read", reading: pretReading() });

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    merchant: "Pret",
    spendDate: "2026-12-08",
    total: { minor: 1_140n, currency: "GBP" },
    vat: { minor: 190n, currency: "GBP" },
    filledFromReceipt: ["merchant", "spend_date", "total", "vat", "category"],
    readingReceipt: false,
    receiptTotal: { minor: 1_140n, currency: "GBP" },
    foreign: null,
    lines: [
      {
        categoryId: await categoryId(services, "Meals"),
        description: null,
        amount: { minor: 1_140n, currency: "GBP" },
        vatRate: "standard_20",
        vat: { minor: 190n, currency: "GBP" },
        original: null,
      },
    ],
  });
});

test("fills no VAT once the company is not VAT registered", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  await services.settings.update(ADMIN, {
    vatRegistered: false,
    receiptRequiredAbove: "10.00",
    maxSpendAgeDays: 90,
  });
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

  await deliver(services, transact, attachmentId, { status: "read", reading: pretReading() });

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    total: { minor: 1_140n },
    vat: { minor: 0n },
    filledFromReceipt: ["merchant", "spend_date", "total", "category"],
  });
});

test("applies only the first reading delivered for an attachment", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await filledReceipt(services, employee, transact);

  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: pretReading({ merchant: field("Itsu") }),
  });

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    merchant: "Pret",
    filledFromReceipt: ["merchant", "spend_date", "total", "vat", "category"],
  });
});

test("stops a pending scan when the reading fails", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

  await deliver(services, transact, attachmentId, { status: "failed", reason: "unavailable" });

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    merchant: null,
    spendDate: null,
    total: null,
    lines: [],
    filledFromReceipt: [],
    readingReceipt: false,
  });
});

test.for<{ outcome: string; result: ReceiptReadResult }>([
  { outcome: "failed", result: { status: "failed", reason: "unreachable" } },
  { outcome: "could read no field", result: { status: "read", reading: UNREAD_FIELDS } },
])("says a reading that $outcome found nothing", async ({ result }, { orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);
  const whileReading = await expenseOf(services, employee.ctx, expenseId);

  await deliver(services, transact, attachmentId, result);

  expect(whileReading.receiptReadFoundNothing).toBe(false);
  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    readingReceipt: false,
    receiptReadFoundNothing: true,
  });
});

test("counts an order number alone as a successful reading", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: { ...UNREAD_FIELDS, receiptNumber: field("A123") },
  });

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    description: "A123",
    receiptReadFoundNothing: false,
  });
});

test("applies only confident fields and active categories from a reading", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const training = (await services.categories.listCategories(ADMIN)).find(
    ({ name }) => name === "Training",
  )!;
  await services.categories.changeCategory(ADMIN, { ...training, active: false });
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: reading({
      merchant: field("Pret", 0.79),
      total: field("11.40"),
      currency: field("GBP"),
      categoryName: field("Training"),
    }),
  });

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    merchant: null,
    spendDate: null,
    filledFromReceipt: ["total"],
    lines: [{ categoryId: null, vatRate: "no_vat" }],
  });
});

test("converts a euro receipt at the ECB rate stored for its date", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  await orm.execute(
    sql`insert into exchange_rates (currency, date, per_eur) values (${"GBP"}, ${"2026-12-08"}, ${"0.8624000000"})`,
  );
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

  await deliver(services, transact, attachmentId, { status: "read", reading: eurReading() });

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    total: { minor: 15_523n, currency: "GBP" },
    receiptTotal: { minor: 18_000n, currency: "EUR" },
    foreign: {
      currency: "EUR",
      total: { minor: 18_000n, currency: "EUR" },
      rate: "0.8624000000",
      source: "ecb_daily",
      rateDate: "2026-12-08",
      flag: null,
    },
    lines: [{ amount: { minor: 15_523n }, original: { minor: 18_000n, currency: "EUR" } }],
    filledFromReceipt: ["merchant", "spend_date", "total", "currency"],
  });
});

test("keeps the receipt total when no exchange rate is stored", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

  await deliver(services, transact, attachmentId, { status: "read", reading: eurReading() });

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    merchant: "Hotel",
    spendDate: "2026-12-08",
    total: null,
    foreign: null,
    receiptTotal: { minor: 18_000n, currency: "EUR" },
    lines: [],
    filledFromReceipt: ["merchant", "spend_date", "currency"],
  });
});

test("writes no history line when a reading fills the expense", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);
  const before = await services.expenses.readHistory(employee.ctx, expenseId, {});

  await deliver(services, transact, attachmentId, { status: "read", reading: pretReading() });

  const after = await services.expenses.readHistory(employee.ctx, expenseId, {});
  expect(after.edges.map(({ node }) => node.id)).toEqual(before.edges.map(({ node }) => node.id));
});

test.for(["submitted", "approved"] as const)(
  "stops a pending scan without changing fields once the expense is %s",
  async (decision, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const { employee, expenseId, attachmentId } = await claimedFilledReceipt(
      services,
      orm,
      seed,
      transact,
      decision,
    );
    await orm.execute(sql`update expense_receipt_scans set status = ${"pending"}`);
    expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
      readingReceipt: true,
    });

    await deliver(services, transact, attachmentId, {
      status: "read",
      reading: pretReading({ merchant: field("Itsu") }),
    });

    expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
      readingReceipt: false,
      merchant: "Pret",
      total: { minor: 1_140n, currency: "GBP" },
      filledFromReceipt: ["merchant", "spend_date", "total", "vat", "category"],
    });
  },
);

type Services = ReturnType<typeof expensesServices>;
type Employee = Awaited<ReturnType<typeof expensesEmployee>>;
type Seed = Parameters<typeof expensesEmployee>[1];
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

function eurReading(): ReceiptReading {
  return reading({
    merchant: field("Hotel"),
    date: field("2026-12-08"),
    total: field("180.00"),
    currency: field("EUR"),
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

async function claimedFilledReceipt(
  services: Services,
  orm: Orm,
  seed: Seed,
  transact: Transact,
  decision: "submitted" | "approved",
) {
  const { employee, manager } = await expensesTeam(orm, seed);
  const { expenseId, attachmentId } = await filledReceipt(services, employee, transact);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [expenseId], title: null });
  if (decision === "approved") await approveClaim(services, manager.ctx);
  return { employee, expenseId, attachmentId };
}

async function approveClaim(services: Services, managerCtx: SecurityContext) {
  const [task] = (await services.tasks.listMyTasks(managerCtx)).needsYou;
  await services.tasks.markDone(managerCtx, task!.id, {
    result: { items: decideAll(1, "approved"), comment: null },
  });
}
