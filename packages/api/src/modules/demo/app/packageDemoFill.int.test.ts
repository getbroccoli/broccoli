import type { Employee } from "@getbroccoli/sdk/employees";
import { type Orm, ormOf, sql, type Tx } from "@getbroccoli/sdk/db";

import {
  connectDatabase,
  createLogger,
  employeesHandle,
  expect,
  test,
  testTransactor,
} from "#test/support";
import { SANDBOX_JOURNAL } from "../../../core/db";
import { claimPackageDemo } from "../../../core/sandboxes";
import { createPackageDemoFill } from "./packageDemoFill";

test("each package's demo part writes its rows with the company's people", async ({
  databaseUrl,
  orm,
  seed,
}) => {
  await sandboxDatabase(databaseUrl, orm);
  const people = [await seed.employee(), await seed.employee()];
  const received: Record<string, readonly Employee[]> = {};
  const writing = (moduleId: string) => ({
    moduleId,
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

test("a second fill on the same database calls no demo part", async ({ databaseUrl, orm }) => {
  await sandboxDatabase(databaseUrl, orm);
  let calls = 0;
  const fill = packageDemoFill(orm, [
    {
      moduleId: "acme.first",
      demo: {
        fill: () => {
          calls += 1;
          return Promise.resolve();
        },
      },
    },
  ]);
  await fill.fillOnce();

  await fill.fillOnce();

  expect(calls).toBe(1);
});

test("fills only modules that were not claimed before start", async ({
  databaseUrl,
  orm,
  transact,
}) => {
  await sandboxDatabase(databaseUrl, orm);
  await transact((tx) => claimPackageDemo(tx, ["acme.first"]));
  const parts = [writingDemoPart("acme.first"), writingDemoPart("acme.second")];

  await packageDemoFill(orm, parts).fillOnce();

  expect(await writtenBy(orm)).toEqual(["acme.second"]);
});

test("a later start fills a newly added module once", async ({ databaseUrl, orm }) => {
  await sandboxDatabase(databaseUrl, orm);
  const first = writingDemoPart("acme.first");
  await packageDemoFill(orm, [first]).fillOnce();
  const fill = packageDemoFill(orm, [first, writingDemoPart("acme.second")]);

  await fill.fillOnce();
  await fill.fillOnce();

  expect(await writtenBy(orm)).toEqual(["acme.first", "acme.second"]);
});

test("a failing demo part leaves none of its rows and the next part still writes", async ({
  databaseUrl,
  orm,
}) => {
  await sandboxDatabase(databaseUrl, orm);
  const failing = {
    moduleId: "acme.broken",
    demo: {
      fill: async (_ctx: unknown, tx: Tx) => {
        await writeRow(tx, "acme.broken");
        throw new Error("Demo part failed");
      },
    },
  };
  const writing = writingDemoPart("acme.second");

  await expect(packageDemoFill(orm, [failing, writing]).fillOnce()).resolves.toBeUndefined();

  expect(await writtenBy(orm)).toEqual(["acme.second"]);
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
  return createPackageDemoFill({
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    employees: employeesHandle(orm),
    parts,
  });
}

function writingDemoPart(moduleId: string) {
  return { moduleId, demo: { fill: (_ctx: unknown, tx: Tx) => writeRow(tx, moduleId) } };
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
