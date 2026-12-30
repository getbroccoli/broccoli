import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";
import type { Transact } from "@getbroccoli/sdk/db";
import type { ReceiptReading } from "@getbroccoli/sdk/files";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  categoryId,
  expect,
  expensesEmployee,
  expensesServices,
  test,
  deliver,
  expenseOf,
  field,
  preparedScan,
  recordMeal,
  servicesWith,
  setMealsLimit,
  UNREAD,
  UNREAD_FIELDS,
} from "#test/support";

const AFTER_TODAY = addDays(todayInLondon(), 7);

test("refuses to claim a receipt with no merchant, date or total", async ({ orm, seed }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const receipt = await services.expenses.prepareReceipt(employee.ctx);

  await expectRefused(
    services,
    employee.ctx,
    [receipt.id],
    "Expense needs a date, a total and a merchant.",
  );
  expect(await expenseOf(services, employee.ctx, receipt.id)).toMatchObject({
    status: "not_claimed",
    shared: "false",
    claimId: null,
  });
});

test.for([
  {
    missing: "a merchant",
    reading: pretReading({ merchant: UNREAD }),
    refusal: "Expense needs a merchant.",
  },
  {
    missing: "a spend date",
    reading: pretReading({ date: UNREAD }),
    refusal: "Pret needs a date.",
  },
  {
    missing: "a total",
    reading: pretReading({ total: UNREAD, currency: UNREAD }),
    refusal: "Pret needs a total.",
  },
  {
    missing: "an exchange rate",
    reading: pretReading({ currency: field("EUR") }),
    refusal: "Pret needs an exchange rate.",
  },
  {
    missing: "an exchange rate and a category",
    reading: pretReading({ currency: field("EUR"), categoryName: UNREAD }),
    refusal: "Pret needs an exchange rate and a category.",
  },
])(
  "refuses to claim a receipt missing $missing",
  async ({ reading: readingValue, refusal }, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const employee = await expensesEmployee(orm, seed);
    const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);
    await deliver(services, transact, attachmentId, { status: "read", reading: readingValue });

    await expectRefused(services, employee.ctx, [expenseId], refusal);
    expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
      status: "not_claimed",
      claimId: null,
    });
  },
);

test("refuses to claim a receipt whose line has no category", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);
  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: pretReading({ categoryName: UNREAD }),
  });

  await expectRefused(services, employee.ctx, [expenseId], "Pret needs a category.");
  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    status: "not_claimed",
    claimId: null,
  });
});

test("refuses to claim a complete receipt while its scan is pending", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId } = await preparedScan(services, employee.ctx, transact);
  await changePret(services, employee.ctx, expenseId, {});

  await expectRefused(
    services,
    employee.ctx,
    [expenseId],
    "Pret has a receipt that is still being read.",
  );
  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    status: "not_claimed",
    claimId: null,
  });
});

test("names every expense that needs something, in the order asked for", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const undated = await filledReceipt(services, employee, transact, { date: UNREAD });
  const unnamed = await filledReceipt(services, employee, transact, { merchant: UNREAD });

  await expectRefused(
    services,
    employee.ctx,
    [undated.expenseId, unnamed.expenseId],
    "Pret needs a date. Expense needs a merchant.",
  );
  await expectRefused(
    services,
    employee.ctx,
    [unnamed.expenseId, undated.expenseId],
    "Expense needs a merchant. Pret needs a date.",
  );
});

test("names what is missing on one expense and what the checks refuse on another", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const undated = await filledReceipt(services, employee, transact, { date: UNREAD });
  const tooDear = await recordMeal(services, employee.ctx, { amount: "26.00", merchant: "Cafe" });
  await setMealsLimit(services, { amountMinor: 2500n, basis: "per_expense", action: "block" });

  await expectRefused(
    services,
    employee.ctx,
    [undated.expenseId, tooDear.id],
    "Pret needs a date. Meals is over its £25.00 an expense limit (£26.00 used).",
  );
});

test("claims a filled receipt with no pending scan", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId } = await filledReceipt(services, employee, transact);

  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expenseId],
    title: null,
  });

  expect(claim).toMatchObject({ status: "submitted", total: { minor: 1_140n, currency: "GBP" } });
  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    status: "submitted",
    claimId: claim.id,
  });
});

test("refuses to claim a receipt printed with a date after today until the date is corrected", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId } = await filledReceipt(services, employee, transact, {
    date: field(AFTER_TODAY),
  });

  await expectRefused(services, employee.ctx, [expenseId], "Pret's spend date is in the future.");

  await changePret(services, employee.ctx, expenseId, { spendDate: "2026-12-08" });
  expect(
    await services.claims.claimExpenses(employee.ctx, { expenseIds: [expenseId], title: null }),
  ).toMatchObject({ status: "submitted", total: { minor: 1_140n, currency: "GBP" } });
});

test("saves another field of a receipt printed with a date after today", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId } = await filledReceipt(services, employee, transact, {
    date: field(AFTER_TODAY),
  });

  const changed = await changePret(services, employee.ctx, expenseId, {
    spendDate: AFTER_TODAY,
    category: "Travel",
  });

  expect(changed).toMatchObject({
    spendDate: AFTER_TODAY,
    lines: [{ categoryId: await categoryId(services, "Travel") }],
    filledFromReceipt: ["merchant", "spend_date", "vat"],
  });
});

test("refuses to move a receipt to another date after today", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId } = await filledReceipt(services, employee, transact, {
    date: field(AFTER_TODAY),
  });

  await expect(
    changePret(services, employee.ctx, expenseId, { spendDate: addDays(AFTER_TODAY, 1) }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "spendDate", code: "in_future" }],
  });
});

test("keeps every mark when an edit saves the same values", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId } = await filledReceipt(services, employee, transact);

  const changed = await changePret(services, employee.ctx, expenseId, {});

  expect(changed.filledFromReceipt).toEqual(["merchant", "spend_date", "total", "vat", "category"]);
});

test("drops only the merchant mark when the merchant changes", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId } = await filledReceipt(services, employee, transact);

  const changed = await changePret(services, employee.ctx, expenseId, {
    merchant: "Pret A Manger",
  });

  expect(changed.filledFromReceipt).toEqual(["spend_date", "total", "vat", "category"]);
});

test.for([
  { case: "replaces the line", amount: "12.00" },
  { case: "splits the line", split: true },
] as const)(
  "drops total, VAT and category when an edit $case",
  async (input, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const employee = await expensesEmployee(orm, seed);
    const { expenseId } = await filledReceipt(services, employee, transact);
    const meals = await categoryId(services, "Meals");
    const lines = input.split
      ? [
          { categoryId: meals, description: null, amount: "6.00", vatRate: "standard_20" as const },
          { categoryId: meals, description: null, amount: "5.40", vatRate: "standard_20" as const },
        ]
      : [
          {
            categoryId: meals,
            description: null,
            amount: input.amount,
            vatRate: "standard_20" as const,
          },
        ];

    const changed = await services.expenses.changeExpense(employee.ctx, {
      expenseId,
      spendDate: "2026-12-08",
      merchant: "Pret",
      description: null,
      lines,
    });

    expect(changed.filledFromReceipt).toEqual(["merchant", "spend_date"]);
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
  overrides: { merchant?: string; spendDate?: string; category?: string },
) {
  return categoryId(services, overrides.category ?? "Meals").then((category) =>
    services.expenses.changeExpense(ctx, {
      expenseId,
      spendDate: overrides.spendDate ?? "2026-12-08",
      merchant: overrides.merchant ?? "Pret",
      description: null,
      lines: [{ categoryId: category, description: null, amount: "11.40", vatRate: "standard_20" }],
    }),
  );
}

/** The preview says why the claim is refused, and submitting refuses it for the same reason. */
async function expectRefused(
  services: ReturnType<typeof servicesWith>["services"],
  ctx: SecurityContext,
  expenseIds: string[],
  refusal: string,
): Promise<void> {
  expect(await services.checks.quoteClaim(ctx, expenseIds)).toMatchObject({ refusal });
  await expect(
    services.claims.claimExpenses(ctx, { expenseIds, title: null }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT", message: refusal });
}
