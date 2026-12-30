import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  attach,
  categoryId,
  decideAll,
  deliver,
  expect,
  expenseOf,
  type expensesServices,
  expensesTeam,
  field,
  preparedScan,
  servicesWith,
  test,
  type TestSeed,
  UNREAD_FIELDS,
} from "#test/support";

test.for(["withdrawn", "rejected"] as const)(
  "shows the employee and their manager no lines after a receipt without a rate replaces one on a %s expense",
  async (ending, { orm, seed, transact }) => {
    const { services, employee, manager, expenseId, readReplacement } = await replacedReceipt(
      orm,
      seed,
      transact,
      ending,
    );

    await readReplacement();

    const withoutLines = {
      merchant: "Hotel Exemple",
      receiptTotal: { minor: 43_390n, currency: "EUR" },
      total: null,
      lines: [],
      unconverted: null,
    };
    expect({
      employee: await expenseOf(services, employee.ctx, expenseId),
      manager: await expenseOf(services, manager.ctx, expenseId),
    }).toMatchObject({ employee: withoutLines, manager: withoutLines });
  },
);

test("refuses to save a replacement receipt without a rate on an expense claimed before", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, employee, expenseId, readReplacement } = await replacedReceipt(
    orm,
    seed,
    transact,
    "withdrawn",
  );
  await readReplacement();

  await expect(
    saveStay(services, employee.ctx, expenseId, { currency: "EUR", source: "ecb_daily" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "rate", code: "unavailable" }],
  });
});

test("claims an expense again once its replacement receipt has a typed rate", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, employee, expenseId, readReplacement } = await replacedReceipt(
    orm,
    seed,
    transact,
    "withdrawn",
  );
  await readReplacement();
  await saveStay(services, employee.ctx, expenseId, {
    currency: "EUR",
    source: "entered_rate",
    rate: "0.9",
  });

  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expenseId],
    title: null,
  });

  expect(claim).toMatchObject({ status: "submitted", total: { minor: 39_051n, currency: "GBP" } });
});

test("keeps the total saved while a replacement receipt without a rate was being read", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, employee, expenseId, readReplacement } = await replacedReceipt(
    orm,
    seed,
    transact,
    "withdrawn",
  );
  await saveStay(services, employee.ctx, expenseId, {
    currency: "EUR",
    source: "card_statement",
    chargedTotal: "380.00",
  });

  await readReplacement();

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    total: { minor: 38_000n, currency: "GBP" },
    foreign: { total: { minor: 43_390n, currency: "EUR" } },
    lines: [{ amount: { minor: 38_000n } }],
    unconverted: null,
    readingReceipt: false,
  });
});

type Services = ReturnType<typeof expensesServices>;
type Foreign = NonNullable<Parameters<Services["expenses"]["changeExpense"]>[1]["foreign"]>;

/**
 * An expense whose claim ended, with its receipt swapped for a €433.90 one still being read. No
 * exchange rate is stored.
 */
async function replacedReceipt(
  orm: Orm,
  seed: TestSeed,
  transact: Transact,
  ending: "withdrawn" | "rejected",
) {
  const { services } = servicesWith(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);
  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: {
      ...UNREAD_FIELDS,
      merchant: field("Pret"),
      date: field("2026-12-08"),
      total: field("11.40"),
      currency: field("GBP"),
      categoryName: field("Meals"),
    },
  });
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expenseId],
    title: null,
  });
  if (ending === "withdrawn") await services.claims.withdrawClaim(employee.ctx, claim.id);
  else await rejectClaim(services, manager.ctx);

  await services.expenses.syncReceipt(employee.ctx, { expenseId, attachmentId, removed: true });
  const replacement = await attach(services, transact, employee.ctx, expenseId, "hotel receipt");
  await services.expenses.syncReceipt(employee.ctx, {
    expenseId,
    attachmentId: replacement.id,
    removed: false,
  });
  const readReplacement = () =>
    deliver(services, transact, replacement.id, {
      status: "read",
      reading: {
        ...UNREAD_FIELDS,
        merchant: field("Hotel Exemple"),
        date: field("2026-12-08"),
        total: field("433.90"),
        currency: field("EUR"),
      },
    });
  return { services, employee, manager, expenseId, readReplacement };
}

async function rejectClaim(services: Services, managerCtx: SecurityContext) {
  const [task] = (await services.tasks.listMyTasks(managerCtx)).needsYou;
  await services.tasks.markDone(managerCtx, task!.id, {
    result: { items: decideAll(1, "rejected", "Wrong receipt"), comment: null },
  });
}

/** Saves the hotel stay as one €433.90 line. */
async function saveStay(
  services: Services,
  ctx: SecurityContext,
  expenseId: string,
  foreign: Foreign,
) {
  return services.expenses.changeExpense(ctx, {
    expenseId,
    merchant: "Hotel Exemple",
    description: null,
    spendDate: "2026-12-08",
    foreign,
    lines: [
      {
        categoryId: await categoryId(services, "Accommodation"),
        description: null,
        original: "433.90",
        vatRate: "no_vat",
      },
    ],
  });
}
