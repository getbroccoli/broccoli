import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";
import { sql, type Orm, type Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  categoryId,
  deliver,
  expect,
  expenseOf,
  expensesEmployee,
  type expensesServices,
  field,
  preparedScan,
  servicesWith,
  test,
  UNREAD_FIELDS,
} from "#test/support";

const AFTER_TODAY = addDays(todayInLondon(), 7);
const STAY = ["189.00", "189.00", "36.00", "9.50", "10.40"];

test("keeps every receipt mark when a receipt without a rate is saved unchanged", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, ctx, expenseId } = await receiptWithoutRate(orm, seed, transact);

  const saved = await saveStay(services, ctx, expenseId);

  expect(saved).toMatchObject({
    filledFromReceipt: ["merchant", "spend_date", "total", "category", "currency", "description"],
    unconverted: { total: { minor: 43_390n, currency: "EUR" } },
  });
});

test.for<{ changed: string; change: StayChange; marks: string[] }>([
  {
    changed: "the currency",
    change: { foreign: { currency: "USD", source: "ecb_daily" } },
    marks: ["merchant", "spend_date", "description"],
  },
  {
    changed: "an amount",
    change: { amounts: withMinibar("12.00") },
    marks: ["merchant", "spend_date", "currency", "description"],
  },
])(
  "marks only what still comes from the receipt after $changed changes without a rate",
  async ({ change, marks }, { orm, seed, transact }) => {
    const { services, ctx, expenseId } = await receiptWithoutRate(orm, seed, transact);

    await saveStay(services, ctx, expenseId, change);

    expect((await expenseOf(services, ctx, expenseId)).filledFromReceipt).toEqual(marks);
  },
);

test.for([
  { printed: "a past date", spendDate: "2026-12-08" },
  { printed: "a date after today", spendDate: AFTER_TODAY },
])(
  "keeps the euro amounts of a receipt with $printed when a description and a category change",
  async ({ spendDate }, { orm, seed, transact }) => {
    const { services, ctx, expenseId } = await receiptWithoutRate(orm, seed, transact, spendDate);
    const accommodation = await categoryId(services, "Accommodation");

    await saveStay(services, ctx, expenseId, {
      spendDate,
      firstLine: { description: "Room, first night", categoryId: accommodation },
    });

    expect(await expenseOf(services, ctx, expenseId)).toMatchObject({
      spendDate,
      total: null,
      foreign: null,
      lines: [],
      unconverted: {
        total: { minor: 43_390n, currency: "EUR" },
        lines: [
          {
            description: "Room, first night",
            categoryId: accommodation,
            original: { minor: 18_900n },
          },
          { description: "Room", original: { minor: 18_900n } },
          { description: "Breakfast", original: { minor: 3_600n } },
          { description: "Minibar", original: { minor: 950n } },
          { description: "City tax", original: { minor: 1_040n } },
        ],
      },
    });
  },
);

test("adds up an edited euro amount and stores no pounds without a rate", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, ctx, expenseId } = await receiptWithoutRate(orm, seed, transact);

  await saveStay(services, ctx, expenseId, { amounts: withMinibar("12.00") });

  expect(await expenseOf(services, ctx, expenseId)).toMatchObject({
    receiptTotal: { minor: 43_390n, currency: "EUR" },
    unconverted: { total: { minor: 43_640n, currency: "EUR" } },
  });
  expect(await storedPounds(orm, expenseId)).toEqual({ total: null, lines: Array(5).fill(null) });
});

test("adds up the euro lines again when one is added and one removed", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, ctx, expenseId } = await receiptWithoutRate(orm, seed, transact);

  const added = await saveStay(services, ctx, expenseId, { amounts: [...STAY, "20.00"] });
  const removed = await saveStay(services, ctx, expenseId, { amounts: STAY.slice(1) });

  expect(added).toMatchObject({ unconverted: { total: { minor: 45_390n, currency: "EUR" } } });
  expect(removed).toMatchObject({ unconverted: { total: { minor: 24_490n, currency: "EUR" } } });
});

test("converts the edited euro amounts once a rate is stored", async ({ orm, seed, transact }) => {
  const { services, ctx, expenseId } = await receiptWithoutRate(orm, seed, transact);
  await saveStay(services, ctx, expenseId, { amounts: withMinibar("12.00") });
  await storeRate(orm);

  const converted = await saveStay(services, ctx, expenseId, { amounts: withMinibar("12.00") });

  expect(converted).toMatchObject({
    total: { minor: 37_635n, currency: "GBP" },
    unconverted: null,
  });
});

test.for<{ way: string; foreign: Foreign; total: bigint }>([
  {
    way: "a rate stored later",
    foreign: { currency: "EUR", source: "ecb_daily" },
    total: 37_419n,
  },
  {
    way: "a typed rate",
    foreign: { currency: "EUR", source: "entered_rate", rate: "0.9" },
    total: 39_051n,
  },
  {
    way: "the amount the card charged",
    foreign: { currency: "EUR", source: "card_statement", chargedTotal: "380.00" },
    total: 38_000n,
  },
])(
  "converts a receipt that had no rate with $way",
  async ({ foreign, total }, { orm, seed, transact }) => {
    const { services, ctx, expenseId } = await receiptWithoutRate(orm, seed, transact);
    expect(await expenseOf(services, ctx, expenseId)).toMatchObject({
      total: null,
      unconverted: { total: { minor: 43_390n } },
    });
    if (foreign.source === "ecb_daily") await storeRate(orm);

    const converted = await saveStay(services, ctx, expenseId, { foreign });

    expect(converted).toMatchObject({
      total: { minor: total, currency: "GBP" },
      foreign: { source: foreign.source, total: { minor: 43_390n, currency: "EUR" } },
      unconverted: null,
    });
    expect(converted.lines.reduce((sum, line) => sum + line.amount.minor, 0n)).toBe(total);
  },
);

test.for<{ refused: string; change: StayChange; field: string; code: string }>([
  {
    refused: "the company currency as the foreign one",
    change: { foreign: { currency: "GBP", source: "ecb_daily" } },
    field: "currency",
    code: "invalid",
  },
  {
    refused: "an unknown currency",
    change: { foreign: { currency: "ZZZ", source: "ecb_daily" } },
    field: "currency",
    code: "invalid",
  },
  {
    refused: "a line without its euro amount",
    change: { firstLine: { original: undefined } },
    field: "lines.0.amount",
    code: "invalid",
  },
  {
    refused: "an unreadable euro amount",
    change: { firstLine: { original: "about 189" } },
    field: "lines.0.original",
    code: "invalid",
  },
  {
    refused: "a zero euro amount",
    change: { firstLine: { original: "0.00" } },
    field: "lines.0.amount",
    code: "positive",
  },
  {
    refused: "a negative euro amount",
    change: { firstLine: { original: "-189.00" } },
    field: "lines.0.amount",
    code: "positive",
  },
  {
    refused: "a pound amount beside the euro one",
    change: { firstLine: { amount: "163.00" } },
    field: "lines.0.amount",
    code: "invalid",
  },
  { refused: "no lines", change: { amounts: [] }, field: "lines", code: "required" },
  {
    refused: "51 lines",
    change: { amounts: Array<string>(51).fill("1.00") },
    field: "lines",
    code: "too_many",
  },
  {
    refused: "a missing typed rate",
    change: { foreign: { currency: "EUR", source: "entered_rate" } },
    field: "rate",
    code: "invalid",
  },
  {
    refused: "a typed rate of zero",
    change: { foreign: { currency: "EUR", source: "entered_rate", rate: "0" } },
    field: "rate",
    code: "invalid",
  },
  {
    refused: "a missing card charge",
    change: { foreign: { currency: "EUR", source: "card_statement" } },
    field: "chargedTotal",
    code: "invalid",
  },
  {
    refused: "a card charge of zero",
    change: { foreign: { currency: "EUR", source: "card_statement", chargedTotal: "0.00" } },
    field: "chargedTotal",
    code: "invalid",
  },
])(
  "refuses $refused on a receipt without a rate and keeps its lines",
  async ({ change, field: refusedField, code }, { orm, seed, transact }) => {
    const { services, ctx, expenseId } = await receiptWithoutRate(orm, seed, transact);

    await expect(saveStay(services, ctx, expenseId, change)).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: refusedField, code }],
    });

    expect(await expenseOf(services, ctx, expenseId)).toMatchObject({
      total: null,
      unconverted: {
        lines: [18_900n, 18_900n, 3_600n, 950n, 1_040n].map((minor) => ({ original: { minor } })),
      },
    });
  },
);

type Services = ReturnType<typeof expensesServices>;
type Seed = Parameters<typeof expensesEmployee>[1];
type ExpenseChange = Parameters<Services["expenses"]["changeExpense"]>[1];
type Foreign = NonNullable<ExpenseChange["foreign"]>;

interface StayChange {
  spendDate?: string;
  amounts?: readonly string[];
  firstLine?: Partial<ExpenseChange["lines"][number]>;
  foreign?: Foreign;
}

/** A €433.90 hotel receipt that was read while no exchange rate was stored. */
async function receiptWithoutRate(
  orm: Orm,
  seed: Seed,
  transact: Transact,
  printed = "2026-12-08",
) {
  const { services } = servicesWith(orm);
  const { ctx } = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, ctx, transact);
  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: {
      ...UNREAD_FIELDS,
      merchant: field("Hotel Exemple"),
      receiptNumber: field("FOLIO-1001"),
      date: field(printed),
      total: field("433.90"),
      currency: field("EUR"),
      items: {
        confidence: 0.99,
        value: STAY.map((amount, index) => ({ description: described(index), amount })),
      },
    },
  });
  return { services, ctx, expenseId };
}

/** Saves the form as the receipt filled it, with `change` on top. */
async function saveStay(
  services: Services,
  ctx: SecurityContext,
  expenseId: string,
  {
    spendDate = "2026-12-08",
    amounts = STAY,
    firstLine = {},
    foreign = { currency: "EUR", source: "ecb_daily" },
  }: StayChange = {},
) {
  const other = await categoryId(services, "Other");
  return services.expenses.changeExpense(ctx, {
    expenseId,
    merchant: "Hotel Exemple",
    description: "FOLIO-1001",
    spendDate,
    foreign,
    lines: amounts.map((original, index) => ({
      categoryId: other,
      description: described(index),
      original,
      vatRate: "no_vat" as const,
      ...(index === 0 ? firstLine : {}),
    })),
  });
}

function described(index: number): string {
  return ["Room", "Room", "Breakfast", "Minibar", "City tax"][index] ?? "Laundry";
}

function withMinibar(amount: string): string[] {
  return STAY.with(3, amount);
}

function storeRate(orm: Orm) {
  return orm.execute(
    sql`insert into exchange_rates (currency, date, per_eur) values (${"GBP"}, ${"2026-12-08"}, ${"0.8624000000"})`,
  );
}

/** The pound columns of an expense and its lines, as stored. */
async function storedPounds(orm: Orm, expenseId: string) {
  const expense = await orm.execute<{ total: string | null }>(
    sql`select total_minor as total from expenses where id = ${expenseId}`,
  );
  const lines = await orm.execute<{ amount: string | null }>(
    sql`select amount_minor as amount from expense_lines where expense_id = ${expenseId}`,
  );
  return { total: expense.rows[0]!.total, lines: lines.rows.map(({ amount }) => amount) };
}
