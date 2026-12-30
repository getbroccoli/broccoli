import { ormOf, sql, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  expect,
  expenseOf,
  type expensesServices,
  expensesEmployee,
  field,
  lockWait,
  preparedScan,
  servicesWith,
  test,
  UNREAD_FIELDS,
} from "#test/support";

test.for([
  { read: "expense", waitsFor: "expense_lines" },
  { read: "expense", waitsFor: "expense_receipt_scans" },
  { read: "list", waitsFor: "expense_lines" },
  { read: "list", waitsFor: "expense_receipt_scans" },
] as const)(
  "the $read shows a receipt as still being read or whole when its scan ends while $waitsFor are read",
  async ({ read, waitsFor }, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const { ctx } = await expensesEmployee(orm, seed);
    const { expenseId, attachmentId } = await preparedScan(services, ctx, transact);
    const scanEnds = (tx: Tx) =>
      services.expenses.applyReceiptRead(tx, { attachmentId, status: "read", reading: HOTEL });

    const answer = await readDuring(orm, transact, { waitsFor, change: scanEnds }, () =>
      READS[read](services, ctx, expenseId),
    );

    const whole = await READS[read](services, ctx, expenseId);
    expect(whole.unconverted?.lines).toHaveLength(5);
    expect([expect.objectContaining({ readingReceipt: true }), whole]).toContainEqual(answer);
  },
);

type Services = ReturnType<typeof expensesServices>;

const READS = { expense: expenseOf, list: listedExpense };

async function listedExpense(services: Services, ctx: SecurityContext, expenseId: string) {
  const { edges } = await services.expenses.listOwnExpenses(ctx, {});
  return edges.map(({ node }) => node).find(({ id }) => id === expenseId)!;
}

/** Runs the read, and commits the change once the read waits for this table. */
async function readDuring<T>(
  orm: Orm,
  transact: Transact,
  { waitsFor, change }: { waitsFor: string; change: (tx: Tx) => Promise<void> },
  read: () => Promise<T>,
): Promise<T> {
  const wait = lockWait(orm);
  const changed = transact(async (tx) => {
    await ormOf(tx).execute(sql`lock table ${sql.identifier(waitsFor)} in access exclusive mode`);
    await wait.hold(tx);
    await change(tx);
  });
  const [, answer] = await wait.during(changed, read);
  await changed;
  if (answer.status === "rejected") throw answer.reason;
  return answer.value;
}

const HOTEL = {
  ...UNREAD_FIELDS,
  merchant: field("Hotel Exemple"),
  date: field("2026-12-08"),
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
};
