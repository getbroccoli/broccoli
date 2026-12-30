import { sql, type Orm, type Transact } from "@getbroccoli/sdk/db";
import { moneyAmountText } from "@getbroccoli/sdk/money";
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

const EUROS = {
  currency: "EUR",
  items: ["10.00", "10.00"],
  total: "20.00",
  vat: { rate: "20", amount: "3.33" },
};
const YEN_WITH_TINY_ITEM = { currency: "JPY", items: ["1", "500"], total: "501" };
const ONE_YEN = { currency: "JPY", items: [], total: "1", categoryName: "Meals" };

test.for<{ receipt: string; printed: Printed; total: bigint; vat: bigint }>([
  { receipt: "20% VAT", printed: EUROS, total: 1_724n, vat: 287n },
  {
    receipt: "5% VAT",
    printed: { ...EUROS, vat: { rate: "5", amount: "0.95" } },
    total: 1_724n,
    vat: 82n,
  },
  {
    receipt: "20% VAT on items of a few cents",
    printed: {
      currency: "EUR",
      items: ["0.04", "0.04"],
      total: "0.08",
      vat: { rate: "20", amount: "0.01" },
    },
    total: 6n,
    vat: 1n,
  },
  {
    receipt: "a one-cent item",
    printed: { currency: "USD", items: ["0.01", "0.99"], total: "1.00" },
    total: 79n,
    vat: 0n,
  },
])(
  "prices a receipt with $receipt the same when its rate comes after the scan",
  async ({ printed, total, vat }, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const { ctx } = await expensesEmployee(orm, seed);
    const waiting = await scan(services, ctx, transact, printed);
    await storeRates(orm);
    const scannedWithRate = await scan(services, ctx, transact, printed);
    const pounds = { total: { minor: total, currency: "GBP" }, vat: { minor: vat } };
    expect(await expenseOf(services, ctx, scannedWithRate.expenseId)).toMatchObject(pounds);

    const converted = await saveForm(services, ctx, waiting.expenseId);

    expect(converted).toMatchObject(pounds);
  },
);

test.for<{ edit: string; change: LineChange; category?: string; whileWaiting: boolean }>([
  { edit: "a description", change: { description: "Taxi" }, whileWaiting: false },
  { edit: "a category", change: {}, category: "Travel", whileWaiting: false },
  {
    edit: "a description, saved while it waited",
    change: { description: "Taxi" },
    whileWaiting: true,
  },
])(
  "keeps the receipt's VAT when a person changed only $edit",
  async ({ change, category, whileWaiting }, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const { ctx } = await expensesEmployee(orm, seed);
    const { expenseId } = await scan(services, ctx, transact, EUROS);
    const edited = changeFirst({
      ...change,
      ...(category ? { categoryId: await categoryId(services, category) } : {}),
    });
    if (whileWaiting) await saveForm(services, ctx, expenseId, edited);
    await storeRates(orm);

    const converted = await saveForm(services, ctx, expenseId, whileWaiting ? {} : edited);

    expect(converted).toMatchObject({ total: { minor: 1_724n }, vat: { minor: 287n } });
  },
);

test.for([
  { when: "while the receipt waited", whileWaiting: true },
  { when: "as the rate was saved", whileWaiting: false },
])(
  "rounds VAT on each line when a person changed an amount $when",
  async ({ whileWaiting }, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const { ctx } = await expensesEmployee(orm, seed);
    const { expenseId } = await scan(services, ctx, transact, EUROS);
    const edited = changeFirst({ original: "12.00" });
    if (whileWaiting) await saveForm(services, ctx, expenseId, edited);
    await storeRates(orm);

    const converted = await saveForm(services, ctx, expenseId, whileWaiting ? {} : edited);

    expect(converted).toMatchObject({
      total: { minor: 1_897n },
      vat: { minor: 317n },
      lines: [{ vat: { minor: 173n } }, { vat: { minor: 144n } }],
    });
  },
);

test.for<{ receipt: string; printed: Printed; edited: Change }>([
  { receipt: "an untouched receipt", printed: YEN_WITH_TINY_ITEM, edited: {} },
  {
    receipt: "an edited receipt",
    printed: YEN_WITH_TINY_ITEM,
    edited: changeFirst({ description: "Paper bag" }),
  },
  { receipt: "a one-yen receipt", printed: ONE_YEN, edited: {} },
])(
  "refuses a line worth under half a penny and leaves $receipt as it was",
  async ({ printed, edited }, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const { ctx } = await expensesEmployee(orm, seed);
    const { expenseId } = await scan(services, ctx, transact, printed);
    const waiting = await saveForm(services, ctx, expenseId, edited);
    await storeRates(orm);

    await expect(saveForm(services, ctx, expenseId)).rejects.toMatchObject({
      fieldErrors: [{ field: "lines.0.amount", code: "positive" }],
    });

    expect(await expenseOf(services, ctx, expenseId)).toEqual(waiting);
  },
);

test("converts a receipt once a person combines its tiny item with another", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const { ctx } = await expensesEmployee(orm, seed);
  const { expenseId } = await scan(services, ctx, transact, YEN_WITH_TINY_ITEM);
  await storeRates(orm);

  const converted = await saveForm(services, ctx, expenseId, {
    edit: ([first]) => [{ ...first!, original: "501" }],
  });

  expect(converted).toMatchObject({
    total: { minor: 216n },
    foreign: { total: { minor: 501n, currency: "JPY" } },
    lines: [{ amount: { minor: 216n }, original: { minor: 501n } }],
  });
});

test.for<{ receipt: string; printed: Printed; chargedTotal: string; amounts: bigint[] }>([
  {
    receipt: "a receipt with a tiny item",
    printed: YEN_WITH_TINY_ITEM,
    chargedTotal: "2.16",
    amounts: [1n, 215n],
  },
  { receipt: "a one-yen receipt", printed: ONE_YEN, chargedTotal: "0.01", amounts: [1n] },
])(
  "shares what the card charged over every line of $receipt",
  async ({ printed, chargedTotal, amounts }, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const { ctx } = await expensesEmployee(orm, seed);
    const { expenseId } = await scan(services, ctx, transact, printed);
    await storeRates(orm);

    const converted = await saveForm(services, ctx, expenseId, {
      foreign: { source: "card_statement", chargedTotal },
    });

    expect(moneyAmountText(converted.total!)).toBe(chargedTotal);
    expect(converted.lines.map((line) => line.amount.minor)).toEqual(amounts);
  },
);

test("keeps every receipt mark when an untouched receipt gets its rate later", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const { ctx } = await expensesEmployee(orm, seed);
  const { expenseId } = await scan(services, ctx, transact, EUROS);
  await storeRates(orm);

  const converted = await saveForm(services, ctx, expenseId);

  expect(converted.filledFromReceipt).toEqual([
    "merchant",
    "spend_date",
    "total",
    "vat",
    "category",
    "currency",
  ]);
});

test("removing the file clears an untouched receipt that got its rate later", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const { ctx } = await expensesEmployee(orm, seed);
  const ids = await scan(services, ctx, transact, EUROS);
  await storeRates(orm);
  await saveForm(services, ctx, ids.expenseId);

  const removed = await services.expenses.syncReceipt(ctx, { ...ids, removed: true });

  expect(removed).toMatchObject({
    merchant: null,
    spendDate: null,
    total: null,
    foreign: null,
    lines: [],
  });
});

test.for<{ entered: string; whileWaiting?: Change; change?: Change }>([
  {
    entered: "a description changed while it waited",
    whileWaiting: changeFirst({ description: "Taxi" }),
  },
  {
    entered: "an amount changed while it waited",
    whileWaiting: changeFirst({ original: "12.00" }),
  },
  { entered: "a description changed later", change: changeFirst({ description: "Taxi" }) },
  { entered: "a typed rate", change: { foreign: { source: "entered_rate", rate: "0.8624" } } },
  {
    entered: "a card charge",
    change: { foreign: { source: "card_statement", chargedTotal: "17.24" } },
  },
])(
  "removing the file keeps the lines of a receipt with $entered",
  async ({ whileWaiting, change }, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const { ctx } = await expensesEmployee(orm, seed);
    const ids = await scan(services, ctx, transact, EUROS);
    if (whileWaiting) await saveForm(services, ctx, ids.expenseId, whileWaiting);
    await storeRates(orm);
    const { total, foreign, lines } = await saveForm(services, ctx, ids.expenseId, change);

    const removed = await services.expenses.syncReceipt(ctx, { ...ids, removed: true });

    expect(removed).toMatchObject({ total, foreign, lines });
  },
);

type Services = ReturnType<typeof expensesServices>;
type ExpenseChange = Parameters<Services["expenses"]["changeExpense"]>[1];
type Line = ExpenseChange["lines"][number];
type LineChange = Partial<Line>;

interface Change {
  edit?: (lines: Line[]) => Line[];
  foreign?: Omit<NonNullable<ExpenseChange["foreign"]>, "currency">;
}

interface Printed {
  currency: string;
  items: readonly string[];
  total: string;
  vat?: { rate: string; amount: string };
  categoryName?: string;
}

/** Reads a made-up receipt into a new draft. */
async function scan(
  services: Services,
  ctx: SecurityContext,
  transact: Transact,
  { currency, items, total, vat, categoryName }: Printed,
) {
  const ids = await preparedScan(services, ctx, transact);
  await deliver(services, transact, ids.attachmentId, {
    status: "read",
    reading: {
      ...UNREAD_FIELDS,
      merchant: field("Example Shop"),
      date: field("2026-12-08"),
      total: field(total),
      currency: field(currency),
      ...(vat ? { vatRate: field(vat.rate), vatAmount: field(vat.amount) } : {}),
      ...(categoryName ? { categoryName: field(categoryName) } : {}),
      items: {
        confidence: 0.99,
        value: items.map((amount, index) => ({ description: `Item ${index + 1}`, amount })),
      },
    },
  });
  return ids;
}

/** Saves a waiting receipt as its form shows it, with a person's `edit` of the lines. */
async function saveForm(
  services: Services,
  ctx: SecurityContext,
  expenseId: string,
  { edit = (lines) => lines, foreign = { source: "ecb_daily" } }: Change = {},
) {
  const { merchant, description, spendDate, unconverted } = await expenseOf(
    services,
    ctx,
    expenseId,
  );
  const lines = unconverted!.lines.map((line) => ({
    categoryId: line.categoryId!,
    description: line.description,
    original: moneyAmountText(line.original),
    vatRate: line.vatRate,
  }));
  return services.expenses.changeExpense(ctx, {
    expenseId,
    merchant: merchant!,
    description,
    spendDate: spendDate!,
    foreign: { currency: unconverted!.currency, ...foreign },
    lines: edit(lines),
  });
}

function changeFirst(change: LineChange): Change {
  return { edit: ([first, ...rest]) => [{ ...first!, ...change }, ...rest] };
}

function storeRates(orm: Orm) {
  return orm.execute(
    sql`insert into exchange_rates (currency, date, per_eur) values ('GBP', '2026-12-08', '0.8624'), ('JPY', '2026-12-08', '200'), ('USD', '2026-12-08', '1.1')`,
  );
}
