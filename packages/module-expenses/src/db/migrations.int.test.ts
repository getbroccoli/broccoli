import { randomUUID } from "node:crypto";

import { type Orm, sql } from "@getbroccoli/sdk/db";

import { expect, test } from "#test/support";

/** Journal `when` of 0006_category_limits, then 0007_receipt_scan. */
const CATEGORY_LIMITS_AT = 1_797_626_178_740;
const RECEIPT_SCAN_AT = 1_797_628_335_681;

test("a fresh database applies category limits and then the receipt scan", async ({ orm }) => {
  const applied = await orm.execute<{ created_at: string }>(sql`
    select created_at::text as created_at
    from drizzle.__expenses_migrations
    order by created_at
  `);
  const times = applied.rows.map((row) => Number(row.created_at));
  const limitsAt = times.indexOf(CATEGORY_LIMITS_AT);
  const scanAt = times.indexOf(RECEIPT_SCAN_AT);
  expect(limitsAt).toBeGreaterThanOrEqual(0);
  expect(scanAt).toBeGreaterThan(limitsAt);

  const columns = await orm.execute<{ name: string }>(sql`
    select column_name as name
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'expense_categories'
      and column_name in ('limit_action', 'limit_amount_minor', 'limit_basis')
  `);
  expect(columns.rows.map((row) => row.name).sort()).toEqual([
    "limit_action",
    "limit_amount_minor",
    "limit_basis",
  ]);
  const scanTable = await orm.execute<{ name: string | null }>(sql`
    select to_regclass('public.expense_receipt_scans')::text as name
  `);
  expect(scanTable.rows[0]?.name).toBe("expense_receipt_scans");
});

test("stores a line without pounds when it has its original amount", async ({ orm }) => {
  await storeLine(orm, { amount: null, original: 18_900, currency: "EUR" });

  const { rows } = await orm.execute(sql`select amount_minor from expense_lines`);
  expect(rows).toEqual([{ amount_minor: null }]);
});

test.for<{ refused: string; line: Partial<LineRow> }>([
  { refused: "no original amount", line: { original: null, currency: null } },
  { refused: "an original amount of zero", line: { original: 0 } },
  { refused: "a negative original amount", line: { original: -18_900 } },
  { refused: "VAT", line: { vatRate: "standard_20", vat: 100 } },
  { refused: "a taxable amount", line: { taxable: 100 } },
  { refused: "a limited amount to pay", line: { pays: 100 } },
  { refused: "miles", line: { miles: "38.0", ratePence: 55 } },
  { refused: "meals", line: { meals: ["breakfast"] } },
])("refuses a line without pounds that has $refused", async ({ line }, { orm }) => {
  await expect(
    storeLine(orm, { amount: null, original: 18_900, currency: "EUR", ...line }),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
});

interface LineRow {
  amount: number | null;
  original: number | null;
  currency: string | null;
  vatRate: string;
  vat: number;
  taxable: number;
  pays: number | null;
  miles: string | null;
  ratePence: number | null;
  meals: string[] | null;
}

/** Stores a line on a new draft of its own. */
async function storeLine(orm: Orm, line: Partial<LineRow>): Promise<void> {
  const meals = line.meals ? sql`array[${sql.join(line.meals, sql`, `)}]::text[]` : sql`null`;
  await orm.execute(sql`
    with employee as (
      insert into employees (first_name, last_name, email)
      values ('Amira', 'Khan', ${`${randomUUID()}@example.com`}) returning id
    ), expense as (
      insert into expenses (employee_id, status, kind, total_currency)
      select id, 'not_claimed', 'receipt', 'GBP' from employee returning id
    )
    insert into expense_lines (
      expense_id, position, amount_minor, original_minor, original_currency, vat_rate, vat_minor,
      taxable_minor, pays_minor, miles, rate_pence, meals
    )
    select id, 1, ${line.amount ?? null}::bigint, ${line.original ?? null}::bigint,
      ${line.currency ?? null}, ${line.vatRate ?? "no_vat"}, ${line.vat ?? 0}::bigint,
      ${line.taxable ?? 0}::bigint, ${line.pays ?? null}::bigint, ${line.miles ?? null}::numeric,
      ${line.ratePence ?? null}::int, ${meals}
    from expense`);
}
