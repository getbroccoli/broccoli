import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { type SQL, sql } from "drizzle-orm";
import { expect, inject, it, onTestFinished } from "vitest";

import { connectDatabase, createEmptyTestDatabase, createLogger } from "#test/support";

/** Journal `when` of 0012_receipt_description, the last migration before a line could wait for a rate. */
const RECEIPT_DESCRIPTION_AT = 1_798_538_153_013;

it("letting a line wait for a rate changes no stored expense", async () => {
  const database = await emptyDatabase();
  await database.migrate([expensesUpTo(RECEIPT_DESCRIPTION_AT)]);
  await database.orm.execute(ONE_EXPENSE_OF_EACH_KIND);
  const before = {
    expenses: await rowsOf(sql`select * from expenses order by id`),
    lines: await rowsOf(sql`select * from expense_lines order by id`),
  };
  expect(before.expenses).toHaveLength(5);
  expect(before.lines).toHaveLength(4);

  await database.migrate([expensesUpTo(Infinity)]);

  expect({
    expenses: await rowsOf(sql`select * from expenses order by id`),
    lines: await rowsOf(sql`select * from expense_lines order by id`),
  }).toMatchObject(before);

  async function rowsOf(query: SQL): Promise<unknown[]> {
    return (await database.orm.execute(query)).rows;
  }
});

/** A pound receipt, a converted one, a journey, a trip and a draft a reading left without a total. */
const ONE_EXPENSE_OF_EACH_KIND = sql`
  insert into employees (id, first_name, last_name, email)
  values ('00000000-0000-4000-8000-000000000001', 'Amira', 'Khan', 'amira@example.com');

  insert into expenses (id, employee_id, status, kind, merchant, spend_date, total_minor, total_currency)
  select id::uuid, '00000000-0000-4000-8000-000000000001', 'not_claimed', kind, merchant,
    '2026-12-08', total, 'GBP'
  from (values
    ('00000000-0000-4000-8000-000000000011', 'receipt', 'Pret', 1140),
    ('00000000-0000-4000-8000-000000000012', 'receipt', 'Hotel Exemple', 15523),
    ('00000000-0000-4000-8000-000000000013', 'mileage', null, 2090),
    ('00000000-0000-4000-8000-000000000014', 'per_diem', null, 0),
    ('00000000-0000-4000-8000-000000000015', 'receipt', null, null)
  ) as stored (id, kind, merchant, total);

  update expenses
  set foreign_currency = 'EUR', foreign_total_minor = 18000, foreign_rate = 0.8624,
    foreign_source = 'ecb_daily', foreign_rate_date = '2026-12-08'
  where merchant = 'Hotel Exemple';

  update expenses
  set receipt_total_minor = 18000, receipt_total_currency = 'EUR',
    filled_from_receipt = array['currency']
  where total_minor is null;

  insert into expense_mileage (
    expense_id, origin, destination, return_journey, miles, vehicle, passengers
  ) values ('00000000-0000-4000-8000-000000000013', 'Leeds', 'York', true, 38, 'car_or_van', 0);

  insert into expense_lines (
    expense_id, position, amount_minor, original_minor, original_currency, vat_rate, vat_minor,
    miles, rate_pence, meals
  ) values
    ('00000000-0000-4000-8000-000000000011', 1, 1140, null, null, 'standard_20', 190, null, null, null),
    ('00000000-0000-4000-8000-000000000012', 1, 15523, 18000, 'EUR', 'no_vat', 0, null, null, null),
    ('00000000-0000-4000-8000-000000000013', 1, 2090, null, null, 'no_vat', 0, 38, 55, null),
    ('00000000-0000-4000-8000-000000000014', 1, 0, null, null, 'no_vat', 0, null, null, array['breakfast'])`;

async function emptyDatabase() {
  const created = await createEmptyTestDatabase(inject("testRun"));
  onTestFinished(() => created.drop());
  const database = connectDatabase(created.url, createLogger("silent"));
  onTestFinished(() => database.close());
  return database;
}

/** The expenses module with only the migrations written up to `when`, in a folder of its own. */
function expensesUpTo(when: number) {
  const source = new URL("../../../module-expenses/drizzle/", import.meta.url);
  const folder = mkdtempSync(join(tmpdir(), "broccoli-expenses-migrations-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  const journal = JSON.parse(readFileSync(new URL("meta/_journal.json", source), "utf8")) as {
    entries: { tag: string; when: number }[];
  };
  const entries = journal.entries.filter((entry) => entry.when <= when);
  mkdirSync(join(folder, "meta"));
  writeFileSync(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
  for (const { tag } of entries) {
    copyFileSync(new URL(`${tag}.sql`, source), join(folder, `${tag}.sql`));
  }
  return {
    moduleId: "expenses",
    journal: { folder: pathToFileURL(folder), table: "__expenses_migrations" },
  };
}
