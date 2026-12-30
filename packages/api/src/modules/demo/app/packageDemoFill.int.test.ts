import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import type { Employee } from "@getbroccoli/sdk/employees";
import { type Orm, ormOf, sql, type Tx } from "@getbroccoli/sdk/db";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import { PERMISSION_PROFILES, type PermissionProfile } from "@getbroccoli/sdk/security";

import {
  connectDatabase,
  createJobRunner,
  createLogger,
  employeeSetup,
  employeesHandle,
  expect,
  SYSTEM,
  test,
  TEST_SECRET_BOX,
  testTransactor,
} from "#test/support";
import { SANDBOX_JOURNAL } from "../../../core/db";
import { permissionProfileRepository } from "../../../core/security";
// eslint-disable-next-line broccoliImports/import-rules -- Use real module composition to register package profiles.
import { createModules, type OptionalModule } from "../../index";
import { createSandboxPeopleService } from "../../employees";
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

const finance = "acme.expenses.FINANCE";
const otherFinance = "acme.other.FINANCE";

test.for([
  { result: "a legacy insert result", profiles: [] },
  { result: "a null entry beside a valid grant", profiles: [finance] },
])(
  "keeps demo writes and applies the valid grants in $result",
  async ({ profiles }, { databaseUrl, orm, seed }) => {
    const user = await seed.user({ email: "aisha@example.com" });
    const sample = await seed.employee({ isDemo: true, userId: user.id });
    const mixed = [null, { employeeId: sample.id, profile: finance }];
    const returned = profiles.length ? mixed : { rowCount: 1 };
    const build = await sampleProfileBuild(databaseUrl, orm, returned);

    await build.loadDeclarations();

    expect(await writtenBy(orm)).toEqual(["acme.expenses"]);
    const held = await permissionProfileRepository(orm).findProfiles([user.id]);
    expect(held.get(user.id) ?? []).toEqual(profiles);
  },
);

test("gives only the package's declared profiles to linked sample people", async ({
  databaseUrl,
  orm,
  seed,
}) => {
  const sampleUser = await seed.user({ email: "aisha@example.com" });
  const realUser = await seed.user({ email: "real@example.com" });
  const aisha = await seed.employee({ isDemo: true, userId: sampleUser.id });
  const real = await seed.employee({ isDemo: false, userId: realUser.id });
  const unlinked = await seed.employee({ isDemo: true });
  const build = await sampleProfileBuild(databaseUrl, orm, [
    { employeeId: aisha.id, profile: finance },
    { employeeId: aisha.id, profile: otherFinance },
    { employeeId: real.id, profile: finance },
    { employeeId: unlinked.id, profile: finance },
    { employeeId: randomUUID(), profile: finance },
  ]);

  await build.loadDeclarations();

  const held = await permissionProfileRepository(orm).findProfiles([sampleUser.id, realUser.id]);
  expect(held.get(sampleUser.id)).toEqual([finance]);
  expect(held.get(realUser.id) ?? []).not.toContain(finance);
  expect(
    (await employeesHandle(orm).read(SYSTEM, [unlinked.id])).get(unlinked.id)?.userId,
  ).toBeNull();
});

test("does not restore a sample profile removed before restart", async ({
  databaseUrl,
  orm,
  seed,
  transact,
}) => {
  const user = await seed.user({ email: "aisha@example.com" });
  const aisha = await seed.employee({ isDemo: true, userId: user.id });
  const build = await sampleProfileBuild(databaseUrl, orm, [
    { employeeId: aisha.id, profile: finance },
  ]);
  await build.loadDeclarations();
  const profiles = permissionProfileRepository(orm);
  expect((await profiles.findProfiles([user.id])).get(user.id)).toContain(finance);
  await transact((tx) => permissionProfileRepository(tx).changeProfiles([user.id], [], [finance]));

  await build.loadDeclarations();

  expect((await profiles.findProfiles([user.id])).get(user.id) ?? []).not.toContain(finance);
});

test("includes the effective module profile in the bounded review label", async ({ orm, seed }) => {
  await seed.owner();
  const aisha = await seed.user({ email: "aisha@example.com", permissionProfiles: [finance] });
  const admin = await seed.user({
    email: "admin@example.com",
    permissionProfiles: ["ADMIN", finance, otherFinance, "acme.other.REVIEW"],
  });
  await seed.employee({ firstName: "Aisha", lastName: "Begum", isDemo: true, userId: aisha.id });
  await seed.employee({ firstName: "Ben", lastName: "Okafor", isDemo: true, userId: admin.id });
  const definition = { builtIn: false, grants: [], operations: [] };
  const people = createSandboxPeopleService(orm, {
    ...PERMISSION_PROFILES,
    [finance]: { ...definition, label: "Finance" },
    [otherFinance]: {
      ...definition,
      label: "International purchases and financial reporting coordinator",
    },
    "acme.other.REVIEW": {
      ...definition,
      label: "Internal process and expense reimbursement reviewer",
    },
  });

  const { people: page } = await people.readPeople(SYSTEM, { search: "", after: null });

  expect(page.find(({ id }) => id === aisha.id)).toMatchObject({
    name: "Aisha Begum",
    label: "Finance",
  });
  const longLabel = page.find(({ id }) => id === admin.id)!.label;
  expect(longLabel).toMatch(/^Admin · Finance · /);
  expect(longLabel.length).toBeLessThanOrEqual(100);
});

async function sampleProfileBuild(databaseUrl: string, orm: Orm, returned: unknown) {
  const dataDir = await mkdtemp(join(tmpdir(), "broccoli-demo-profiles-"));
  const logger = createLogger("silent");
  const database = connectDatabase(databaseUrl, logger);
  onTestFinished(async () => {
    await database.close();
    await rm(dataDir, { recursive: true, force: true });
  });
  await orm.execute(sql`create table demo_rows (module_id text not null)`);
  const expenses: OptionalModule = {
    definition: {
      id: "acme.expenses",
      version: "0.1.0",
      sdkRange: SDK_VERSION,
      dependsOn: [],
      create: () => ({
        name: "Expenses",
        permissions: {
          profiles: [{ key: finance, label: "Finance", description: "Checks claims.", grants: [] }],
        },
        parts: { demo: writingDemoPart("acme.expenses", returned).demo },
      }),
    },
    web: { digest: `sha256:${"0".repeat(64)}`, folder: dataDir, entry: "web/index.js", files: [] },
  };
  const other: OptionalModule = {
    definition: {
      id: "acme.other",
      version: "0.1.0",
      sdkRange: SDK_VERSION,
      dependsOn: [],
      create: () => ({
        name: "Other",
        permissions: {
          profiles: [
            {
              key: otherFinance,
              label: "Other finance",
              description: "Checks other claims.",
              grants: [],
            },
          ],
        },
      }),
    },
  };
  const build = createModules(
    {
      dataDir,
      orm,
      transact: testTransactor(orm),
      logger,
      secretBox: TEST_SECRET_BOX,
      jobs: createJobRunner(databaseUrl, logger).queue,
    },
    {
      deployment: {
        mode: "sandbox",
        sandboxId: "",
        runId: "",
        readoutToken: "",
        name: "",
        release: "1.0",
        slot: "AGENT",
      },
      release: "1.0",
      modules: [expenses, other],
      brandLookupUrl: null,
      slack: null,
      broccoliAiUrl: null,
      openRouter: { url: "https://example.com", key: null },
      resendApiUrl: "https://example.com",
      googleRoutesUrl: "https://example.com",
      ecbHistoryUrl: null,
    },
  );
  await database.migrate(build.migrations);
  return build;
}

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

function writingDemoPart(moduleId: string, returned?: unknown) {
  const fill = async (_ctx: unknown, tx: Tx) => {
    await writeRow(tx, moduleId);
    return returned as readonly { employeeId: string; profile: PermissionProfile }[] | undefined;
  };
  return { moduleId, key: moduleId, demo: { fill } };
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
