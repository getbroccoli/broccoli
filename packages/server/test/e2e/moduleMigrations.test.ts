import { readFileSync } from "node:fs";

import { sql } from "drizzle-orm";
import { expect, inject, it, onTestFinished } from "vitest";

import {
  connectDatabase,
  createEmptyTestDatabase,
  createLogger,
  optionalModules,
  type RunningServer,
  startTestBroccoliServer,
  waitForStartup,
} from "#test/support";

const run = inject("testRun");
const READY = { httpStatus: 200, status: "ready" };
const withoutTimeOff = { modules: optionalModules({ timeOff: false }) };

it("a build with its built-in modules has recorded every journal when startup resolves", async () => {
  const { url, orm } = await emptyDatabase();
  const server = await startTestBroccoliServer(url);
  onTestFinished(() => server.stop());

  const counts = await orm.execute(sql`
    select (select count(*)::int from drizzle.__drizzle_migrations) as core,
           (select count(*)::int from drizzle.__time_off_migrations) as time_off,
           (select count(*)::int from drizzle.__expenses_migrations) as expenses,
           (select count(*)::int from drizzle.__inventory_migrations) as inventory
  `);
  expect(counts.rows).toEqual([
    {
      core: journalLength("api"),
      time_off: journalLength("module-time-off"),
      expenses: journalLength("module-expenses"),
      inventory: journalLength("module-inventory"),
    },
  ]);
});

it("a build without time off creates no time off tables", async () => {
  const { url, orm } = await emptyDatabase();
  await expectReady(await startTestBroccoliServer(url, withoutTimeOff));

  const tables = await orm.execute(sql`
    select tablename from pg_tables where schemaname = 'public'
    and (starts_with(tablename, 'time_off') or starts_with(tablename, 'allowance'))
    order by tablename
  `);
  expect(tables.rows).toEqual([]);
  const relations = await orm.execute(sql`
    select to_regclass('drizzle.__time_off_migrations') as journal,
           to_regclass('public.terms') is not null as terms,
           to_regclass('public.employee_terms') is not null as employee_terms
  `);
  expect(relations.rows).toEqual([{ journal: null, terms: true, employee_terms: true }]);
});

it("registering time off adds its tables to a database migrated without it", async () => {
  const { url, orm } = await emptyDatabase();
  const first = await startTestBroccoliServer(url, withoutTimeOff);
  await expectReady(first);
  await first.stop();

  await expectReady(await startTestBroccoliServer(url));

  const tables = await orm.execute(
    sql`select to_regclass('public.time_off') is not null as time_off`,
  );
  expect(tables.rows).toEqual([{ time_off: true }]);
});

async function emptyDatabase() {
  const database = await createEmptyTestDatabase(run);
  onTestFinished(() => database.drop());
  const connection = connectDatabase(database.url, createLogger("silent"));
  onTestFinished(() => connection.close());
  return { url: database.url, orm: connection.orm };
}

async function expectReady(server: RunningServer) {
  onTestFinished(() => server.stop());
  expect(await waitForStartup(server)).toEqual(READY);
}

function journalLength(packageName: string): number {
  const file = new URL(`../../../${packageName}/drizzle/meta/_journal.json`, import.meta.url);
  const journal = JSON.parse(readFileSync(file, "utf8")) as { entries: unknown[] };
  return journal.entries.length;
}
