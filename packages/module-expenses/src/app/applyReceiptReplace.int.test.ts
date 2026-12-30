import { sql } from "@getbroccoli/sdk/db";
import type { ReceiptReading } from "@getbroccoli/sdk/files";

import {
  expect,
  expensesEmployee,
  test,
  attach,
  deliver,
  expenseOf,
  field,
  preparedScan,
  servicesWith,
  UNREAD_FIELDS,
} from "#test/support";

test("does not fill from a reading whose scan was replaced", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);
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
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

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

test("fills only the replacement's lines after a foreign receipt without a rate is removed", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);
  await deliver(services, transact, attachmentId, { status: "read", reading: eurReading() });
  await services.expenses.syncReceipt(employee.ctx, { expenseId, attachmentId, removed: true });
  const next = await attach(services, transact, employee.ctx, expenseId, "next receipt");
  await services.expenses.syncReceipt(employee.ctx, {
    expenseId,
    attachmentId: next.id,
    removed: false,
  });

  await deliver(services, transact, next.id, {
    status: "read",
    reading: eurReading({ total: field("95.00") }),
  });

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    receiptTotal: { minor: 9_500n, currency: "EUR" },
    unconverted: {
      total: { minor: 9_500n, currency: "EUR" },
      lines: [{ original: { minor: 9_500n, currency: "EUR" } }],
    },
  });
});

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

function eurReading(overrides: ReceiptReadingPatch = {}): ReceiptReading {
  return reading({
    merchant: field("Hotel"),
    date: field("2026-12-08"),
    total: field("180.00"),
    currency: field("EUR"),
    ...overrides,
  });
}
