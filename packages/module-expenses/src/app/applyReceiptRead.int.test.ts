import { sql, type Orm, type Transact } from "@getbroccoli/sdk/db";
import type { Files, ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";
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
} from "#test/support";

import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

test("stores and marks the fields a receipt reading fills", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);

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
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);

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
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);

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
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);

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
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);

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
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);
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

interface FakeFilesOptions {
  queue?: boolean;
  available?: boolean;
}

const UNREAD = { unread: "missing" } as const;

const UNREAD_FIELDS = Object.fromEntries(
  "merchant date total currency net vatAmount vatRate tip discount receiptNumber country categoryName items"
    .split(" ")
    .map((name) => [name, UNREAD]),
) as unknown as ReceiptReading;

function fakeFiles({ queue = true, available = true }: FakeFilesOptions = {}) {
  const reads: { attachmentId: string; categoryNames: readonly string[] }[] = [];
  const files: Files = {
    readReceipt: (_tx, { attachmentId, categoryNames = [] }) => {
      reads.push({ attachmentId, categoryNames });
      return Promise.resolve(queue);
    },
    receiptReadingAvailable: () => Promise.resolve(available),
  };
  return { files, reads };
}

function servicesWith(orm: Orm, options: FakeFilesOptions = {}) {
  const { files, reads } = fakeFiles(options);
  return { services: expensesServices(orm, undefined, { files }), reads };
}

function field(value: string, confidence = 0.8) {
  return { value, confidence };
}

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

function attach(services: Services, transact: Transact, ctx: SecurityContext, expenseId: string) {
  return transact((tx) =>
    services.records.trusted(tx).addAttachment(ctx, {
      recordType: EXPENSE_RECORD_TYPE,
      recordId: expenseId,
      name: "receipt.txt",
      bytes: Buffer.from("receipt"),
    }),
  );
}

async function preparedScan(services: Services, employee: Employee, transact: Transact) {
  const expense = await services.expenses.prepareReceipt(employee.ctx);
  const attachment = await attach(services, transact, employee.ctx, expense.id);
  await services.expenses.syncReceipt(employee.ctx, {
    expenseId: expense.id,
    attachmentId: attachment.id,
    removed: false,
  });
  return { expenseId: expense.id, attachmentId: attachment.id };
}

function deliver(
  services: Services,
  transact: Transact,
  attachmentId: string,
  result: ReceiptReadResult,
) {
  return transact((tx) => services.expenses.applyReceiptRead(tx, { attachmentId, ...result }));
}

async function filledReceipt(
  services: Services,
  employee: Employee,
  transact: Transact,
  overrides: ReceiptReadingPatch = {},
) {
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);
  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: pretReading(overrides),
  });
  return { expenseId, attachmentId };
}

function expenseOf(services: Services, ctx: SecurityContext, expenseId: string) {
  return services.expenses
    .readExpenses(ctx, [expenseId])
    .then((expenses) => expenses.get(expenseId)!);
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
