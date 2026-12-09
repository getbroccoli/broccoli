import { exampleMigrations, exampleModule } from "@getbroccoli/module-example";

import {
  expect,
  optionalModules,
  prepareSandbox,
  sandboxTest,
  sandboxHost,
  sandboxRows,
  tempSandboxFolder,
  test,
  TestEnv,
} from "#test/support";

sandboxTest(
  "a new sandbox shows the package's demo items assigned to demo people",
  async ({ live }) => {
    const prepared = await prepareSandbox(live, "PEOPLE");

    const host = await sandboxHost(live, prepared, {
      slot: "PEOPLE",
      modules: await withExample(),
    });

    expect(await demoCounts(host.databaseUrl)).toMatchObject({ items: 4, byDemoPeople: 4 });
  },
);

sandboxTest(
  "starting the same sandbox database again writes no demo data twice",
  async ({ live }) => {
    const prepared = await prepareSandbox(live, "PEOPLE");
    const modules = await withExample();
    const first = await sandboxHost(live, prepared, { slot: "PEOPLE", modules });
    const before = await demoCounts(first.databaseUrl);
    await first.stop();

    const second = await sandboxHost(live, prepared, { slot: "PEOPLE", modules });

    expect(await demoCounts(second.databaseUrl)).toEqual(before);
  },
);

test("a self-hosted start writes no package demo data", async () => {
  const env = await TestEnv.start({ modules: await withExample() });
  try {
    const rows = await sandboxRows(
      env.db.url,
      `select (select count(*)::int from example_assets) as "assets",
        (select count(*)::int from example_items) as "items"`,
    );

    expect(rows).toEqual([{ assets: 0, items: 0 }]);
  } finally {
    await env.stop();
  }
});

/** The build's modules with the example as a package, which only a package's `web` marks. */
async function withExample() {
  const folder = await tempSandboxFolder();
  const web = { digest: "sha256:" + "0".repeat(64), folder, entry: "web/index.js", files: [] };
  return [
    ...optionalModules({ timeOff: true }),
    { definition: exampleModule, migrations: exampleMigrations, web },
  ];
}

async function demoCounts(databaseUrl: string) {
  const [row] = await sandboxRows<{ items: number; byDemoPeople: number; people: number }>(
    databaseUrl,
    `select (select count(*)::int from example_items) as "items",
      (select count(*)::int from example_items i join employees e on e.id = i.assignee_id
        where e.is_demo) as "byDemoPeople",
      (select count(*)::int from employees where is_demo) as "people"`,
  );
  return row;
}
