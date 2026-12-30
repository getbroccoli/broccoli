import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";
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

test("keeps a receipt without items as one euro line when no exchange rate is stored", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

  await deliver(services, transact, attachmentId, { status: "read", reading: eurReading() });

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    merchant: "Hotel",
    spendDate: "2026-12-08",
    receiptTotal: { minor: 18_000n, currency: "EUR" },
    unconverted: {
      currency: "EUR",
      total: { minor: 18_000n, currency: "EUR" },
      lines: [{ description: null, original: { minor: 18_000n, currency: "EUR" } }],
    },
    filledFromReceipt: ["merchant", "spend_date", "total", "currency"],
  });
});

test.for([
  { printed: "a past date", date: "2026-12-08" },
  { printed: "a date after today", date: addDays(todayInLondon(), 7) },
])(
  "converts every item of a receipt printed with $printed",
  async ({ date }, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const employee = await expensesEmployee(orm, seed);
    await orm.execute(
      sql`insert into exchange_rates (currency, date, per_eur) values (${"GBP"}, ${"2026-12-08"}, ${"0.8624000000"})`,
    );
    const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

    await deliver(services, transact, attachmentId, {
      status: "read",
      reading: hotelReading(date),
    });

    expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
      spendDate: date,
      total: { minor: 37_419n, currency: "GBP" },
      foreign: { total: { minor: 43_390n, currency: "EUR" }, rateDate: "2026-12-08" },
      lines: [
        { description: "Room", amount: { minor: 16_299n }, original: { minor: 18_900n } },
        { description: "Room", amount: { minor: 16_299n }, original: { minor: 18_900n } },
        { description: "Breakfast", amount: { minor: 3_105n }, original: { minor: 3_600n } },
        { description: "Minibar", amount: { minor: 819n }, original: { minor: 950n } },
        { description: "City tax", amount: { minor: 897n }, original: { minor: 1_040n } },
      ],
    });
  },
);

test.for([
  { printed: "a past date", date: "2026-12-08" },
  { printed: "a date after today", date: addDays(todayInLondon(), 7) },
])(
  "keeps every item in euros, and no pounds, for a receipt printed with $printed and no rate",
  async ({ date }, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const employee = await expensesEmployee(orm, seed);
    const other = await categoryId(services, "Other");
    const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

    await deliver(services, transact, attachmentId, {
      status: "read",
      reading: hotelReading(date),
    });

    expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
      merchant: "Hotel Exemple",
      spendDate: date,
      total: null,
      vat: null,
      foreign: null,
      lines: [],
      receiptTotal: { minor: 43_390n, currency: "EUR" },
      unconverted: {
        currency: "EUR",
        total: { minor: 43_390n, currency: "EUR" },
        lines: [
          { categoryId: other, description: "Room", original: { minor: 18_900n } },
          { categoryId: other, description: "Room", original: { minor: 18_900n } },
          { categoryId: other, description: "Breakfast", original: { minor: 3_600n } },
          { categoryId: other, description: "Minibar", original: { minor: 950n } },
          { categoryId: other, description: "City tax", original: { minor: 1_040n } },
        ],
      },
    });
    const { rows } = await orm.execute(
      sql`select e.total_minor, l.amount_minor from expense_lines l join expenses e on e.id = l.expense_id`,
    );
    expect(rows).toEqual(Array(5).fill({ total_minor: null, amount_minor: null }));
  },
);

test("adds no second set of euro lines when a reading is delivered twice", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);
  const result = { status: "read" as const, reading: hotelReading("2026-12-08") };
  await deliver(services, transact, attachmentId, result);
  const first = await expenseOf(services, employee.ctx, expenseId);

  await deliver(services, transact, attachmentId, result);

  expect(first).toMatchObject({ unconverted: { total: { minor: 43_390n } } });
  expect(await expenseOf(services, employee.ctx, expenseId)).toEqual(first);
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

function hotelReading(date: string): ReceiptReading {
  return reading({
    merchant: field("Hotel Exemple"),
    receiptNumber: field("FOLIO-1001"),
    date: field(date),
    total: field("433.90"),
    currency: field("EUR"),
    items: {
      confidence: 0.99,
      value: [
        { description: "Room", amount: "189.00" },
        { description: "Room", amount: "189.00" },
        { description: "Breakfast", amount: "36.00" },
        { description: "Minibar", amount: "9.50" },
        { description: "City tax", amount: "10.40" },
      ],
    },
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
