import type { Transact } from "@getbroccoli/sdk/db";
import type { ReceiptReading } from "@getbroccoli/sdk/files";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  decideAll,
  expect,
  expensesAgent,
  expensesServices,
  expensesTeam,
  test,
  attach,
  deliver,
  expenseOf,
  field,
  preparedScan,
  servicesWith,
  UNREAD_FIELDS,
} from "#test/support";

test("refuses a read-only agent preparing a receipt", async ({ orm, seed }) => {
  const { services } = servicesWith(orm);
  const { agent } = await expensesAgent(orm, seed, ["broccoli:read"]);

  await expect(services.expenses.prepareReceipt(agent)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("refuses a read-only agent syncing a receipt", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const { agent, person } = await expensesAgent(orm, seed, ["broccoli:read"]);
  const expense = await services.expenses.prepareReceipt(person);
  const attachment = await attach(services, transact, person, expense.id);

  await expect(
    services.expenses.syncReceipt(agent, {
      expenseId: expense.id,
      attachmentId: attachment.id,
      removed: false,
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await expenseOf(services, person, expense.id)).toMatchObject({
    readingReceipt: false,
  });
});

test("refuses a manager clearing a rejected report's scanned fields", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const { expenseId, attachmentId } = await filledReceipt(services, employee.ctx, transact);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [expenseId], title: null });
  await rejectClaim(services, manager.ctx);

  await expect(
    services.expenses.syncReceipt(manager.ctx, { expenseId, attachmentId, removed: true }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    merchant: "Pret",
  });
});

type Services = ReturnType<typeof expensesServices>;
type ReceiptReadingPatch = Partial<ReceiptReading>;

function pretReading(overrides: ReceiptReadingPatch = {}): ReceiptReading {
  return {
    ...UNREAD_FIELDS,
    merchant: field("Pret"),
    date: field("2026-12-08"),
    total: field("11.40"),
    currency: field("GBP"),
    vatRate: field("20"),
    categoryName: field("Meals"),
    ...overrides,
  };
}

async function filledReceipt(services: Services, ctx: SecurityContext, transact: Transact) {
  const { expenseId, attachmentId } = await preparedScan(services, ctx, transact);
  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: pretReading(),
  });
  return { expenseId, attachmentId };
}

async function rejectClaim(services: Services, managerCtx: SecurityContext) {
  const [task] = (await services.tasks.listMyTasks(managerCtx)).needsYou;
  await services.tasks.markDone(managerCtx, task!.id, {
    result: { items: decideAll(1, "rejected", "Personal trip"), comment: null },
  });
}
