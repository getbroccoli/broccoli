import { sql } from "@getbroccoli/sdk/db";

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
