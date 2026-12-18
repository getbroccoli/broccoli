import { sql, type Orm, type Transact } from "@getbroccoli/sdk/db";
import type { Files, ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { expect, expensesEmployee, expensesServices, test } from "#test/support";

import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

test("does not fill from a reading whose scan was replaced", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);
  const replacementId = crypto.randomUUID();
  const locked = Promise.withResolvers<number>();
  const release = Promise.withResolvers<void>();
  const holding = orm.transaction(async (tx) => {
    const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    await tx.execute(sql`select id from expenses where id = ${expenseId} for update`);
    await tx.execute(sql`delete from expense_receipt_scans where expense_id = ${expenseId}`);
    await tx.execute(
      sql`insert into expense_receipt_scans (expense_id, attachment_id, status)
          values (${expenseId}, ${replacementId}, ${"pending"})`,
    );
    locked.resolve(rows[0]!.pid);
    await release.promise;
  });
  const blockingPid = await locked.promise;
  const applying = transact((tx) =>
    services.expenses.applyReceiptRead(tx, {
      attachmentId,
      status: "read",
      reading: pretReading(),
    }),
  );
  try {
    await expect
      .poll(
        async () => {
          const { rows } = await orm.execute<{ waiting: boolean }>(sql`
            select exists (
              select from pg_stat_activity
              where datname = current_database()
                and ${blockingPid} = any(pg_blocking_pids(pid))
            ) as waiting
          `);
          return rows[0]!.waiting;
        },
        { timeout: 5_000 },
      )
      .toBe(true);
  } finally {
    release.resolve();
    await holding;
    await applying;
  }

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    merchant: null,
    readingReceipt: true,
  });
  const scan = await orm.execute<{ attachmentId: string; status: string }>(sql`
    select attachment_id as "attachmentId", status
    from expense_receipt_scans
    where expense_id = ${expenseId}
  `);
  expect(scan.rows).toEqual([{ attachmentId: replacementId, status: "pending" }]);
});

test("does not look up an exchange rate for an impossible reading date", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  await orm.execute(
    sql`insert into exchange_rates (currency, date, per_eur) values (${"GBP"}, ${"2026-02-28"}, ${"0.8624000000"})`,
  );
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);

  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: eurReading({ date: field("2026-02-31", 0.9) }),
  });

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    spendDate: null,
    total: null,
    foreign: null,
    receiptTotal: { minor: 18_000n, currency: "EUR" },
  });
});

type Services = ReturnType<typeof expensesServices>;
type Employee = Awaited<ReturnType<typeof expensesEmployee>>;
type ReceiptReadingPatch = Partial<ReceiptReading>;

interface FakeFilesOptions {
  queue?: boolean;
  available?: boolean;
}

const UNREAD = { unread: "missing" } as const;

const UNREAD_FIELDS: ReceiptReading = {
  merchant: UNREAD,
  date: UNREAD,
  total: UNREAD,
  currency: UNREAD,
  net: UNREAD,
  vatAmount: UNREAD,
  vatRate: UNREAD,
  tip: UNREAD,
  discount: UNREAD,
  receiptNumber: UNREAD,
  country: UNREAD,
  categoryName: UNREAD,
  items: UNREAD,
};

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

function eurReading(overrides: ReceiptReadingPatch = {}): ReceiptReading {
  return reading({
    merchant: field("Hotel"),
    date: field("2026-12-08"),
    total: field("180.00"),
    currency: field("EUR"),
    ...overrides,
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

function expenseOf(services: Services, ctx: SecurityContext, expenseId: string) {
  return services.expenses
    .readExpenses(ctx, [expenseId])
    .then((expenses) => expenses.get(expenseId)!);
}
