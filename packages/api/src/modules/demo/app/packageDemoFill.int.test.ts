import type { Employee } from "@getbroccoli/sdk/employees";
import { type Orm, ormOf, sql, type Tx } from "@getbroccoli/sdk/db";

import {
  connectDatabase,
  createLogger,
  employeeSetup,
  employeesHandle,
  expect,
  SYSTEM,
  test,
  testTransactor,
} from "#test/support";
import { SANDBOX_JOURNAL } from "../../../core/db";
import { createPackageDemoFill } from "./packageDemoFill";

test("each package's demo part writes its rows with the company's people", async ({
  databaseUrl,
  orm,
  seed,
}) => {
  await sandboxDatabase(databaseUrl, orm);
  const people = [await seed.employee({ isDemo: true }), await seed.employee({ isDemo: true })];
  const received: Record<string, readonly Employee[]> = {};
  const writing = (moduleId: string) => ({
    moduleId,
    key: moduleId,
    demo: {
      fill: async (_ctx: unknown, tx: Tx, given: readonly Employee[]) => {
        received[moduleId] = given;
        await writeRow(tx, moduleId);
      },
    },
  });

  await packageDemoFill(orm, [writing("acme.first"), writing("acme.second")]).fillOnce();

  expect(await writtenBy(orm)).toEqual(["acme.first", "acme.second"]);
  expect(received["acme.first"]?.map(({ id }) => id).sort()).toEqual(
    people.map(({ id }) => id).sort(),
  );
  expect(received["acme.second"]).toHaveLength(2);
});

test("a second fill on the same database writes no demo rows", async ({
  databaseUrl,
  orm,
  seed,
}) => {
  await sandboxDatabase(databaseUrl, orm);
  await seed.employee({ isDemo: true });
  const fill = packageDemoFill(orm, [writingDemoPart("acme.first")]);
  await fill.fillOnce();

  await fill.fillOnce();

  expect(await writtenBy(orm)).toEqual(["acme.first"]);
});

test("writes no sample data when the database has only real people", async ({
  databaseUrl,
  orm,
  seed,
}) => {
  await sandboxDatabase(databaseUrl, orm);
  await seed.employee({ isDemo: false });
  const fill = packageDemoFill(orm, [writingDemoPart("acme.first")]);

  await fill.fillOnce();

  expect(await writtenBy(orm)).toEqual([]);
});

test("a demo part that rolls back fills on the next start", async ({ databaseUrl, orm, seed }) => {
  await sandboxDatabase(databaseUrl, orm);
  await seed.employee({ isDemo: true });
  let fails = true;
  const failing = {
    moduleId: "acme.broken",
    key: "acme.broken",
    demo: {
      fill: async (_ctx: unknown, tx: Tx) => {
        await writeRow(tx, "acme.broken");
        if (fails) throw new Error("Demo part failed");
      },
    },
  };
  const fill = packageDemoFill(orm, [failing, writingDemoPart("acme.second")]);
  await fill.fillOnce();
  expect(await writtenBy(orm)).toEqual(["acme.second"]);
  fails = false;

  await fill.fillOnce();

  expect(await writtenBy(orm)).toEqual(["acme.broken", "acme.second"]);
});

/** Adds the sandbox journal and a table the stub parts write to. */
async function sandboxDatabase(databaseUrl: string, orm: Orm) {
  const database = connectDatabase(databaseUrl, createLogger("silent"));
  try {
    await database.migrate([SANDBOX_JOURNAL]);
  } finally {
    await database.close();
  }
  await orm.execute(sql`create table demo_rows (module_id text not null)`);
}

function packageDemoFill(orm: Orm, parts: Parameters<typeof createPackageDemoFill>[0]["parts"]) {
  const dependencies = {
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    employees: employeesHandle(orm),
    hasDemoPeople: () => employeeSetup.hasDemoEmployees(SYSTEM, orm),
    parts,
  };
  return createPackageDemoFill(dependencies);
}

function writingDemoPart(moduleId: string) {
  return {
    moduleId,
    key: moduleId,
    demo: { fill: (_ctx: unknown, tx: Tx) => writeRow(tx, moduleId) },
  };
}

async function writeRow(tx: Tx, moduleId: string) {
  await ormOf(tx).execute(sql`insert into demo_rows (module_id) values (${moduleId})`);
}

async function writtenBy(orm: Orm) {
  const { rows } = await orm.execute<{ module_id: string }>(
    sql`select module_id from demo_rows order by module_id`,
  );
  return rows.map(({ module_id }) => module_id);
}
