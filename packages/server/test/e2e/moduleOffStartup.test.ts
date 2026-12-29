import { sql } from "drizzle-orm";
import {
  loadLiveBuildPackages,
  MigrationFailed,
  ModuleDefinitionInvalid,
  recordModuleStartFailure,
  type OptionalModule,
} from "@getbroccoli/api";
import { migrationPackage, storedCandidate } from "@getbroccoli/api/testing";
import { exampleJournal } from "@getbroccoli/module-example/testing";
import { defineModule, SDK_VERSION } from "@getbroccoli/sdk/module";
import { onTestFinished } from "vitest";

import {
  confirmedBuild,
  expect,
  optionalModules,
  type SandboxLive,
  sandboxTest as test,
  seedBuildApproval,
  startTestBroccoliServer,
  storeSandboxExample,
  tempSandboxFolder,
  testLiveImage,
  waitForStartup,
} from "#test/support";

test("starts without a refused package whose journal predates module_off", async ({
  live,
  orm,
  databaseUrl,
}) => {
  const previous = migrationPackage("acme.incompatible");
  await storedCandidate(live, previous);
  await seedBuildApproval(orm, [previous.digest], confirmedBuild());
  await expectReady(databaseUrl, (await loadLive(live)).modules);

  const incompatible = migrationPackage(previous.moduleId, "declared", { sdk: "^99.0.0" });
  const healthy = migrationPackage("acme.healthy", "none");
  await storedCandidate(live, incompatible);
  await storedCandidate(live, healthy);
  await seedBuildApproval(orm, [incompatible.digest, healthy.digest], confirmedBuild(2n));
  await orm.execute(sql`drop table module_off`);

  const { modules } = await loadLive(live);

  expect(modules.map(({ definition }) => definition.id)).toEqual([healthy.moduleId]);
  await expectReady(databaseUrl, modules);
});

test("records a failed package migration and starts without the package on retry", async ({
  live,
  orm,
  databaseUrl,
}) => {
  const broken = migrationPackage("acme.broken", "declared", {
    migrationSql: "create table account (id text)",
  });
  const healthy = migrationPackage("acme.healthy", "none");
  await storedCandidate(live, broken);
  await storedCandidate(live, healthy);
  await seedBuildApproval(orm, [broken.digest, healthy.digest], confirmedBuild());
  const first = await loadLive(live);

  const start = startTestBroccoliServer(databaseUrl, { modules: first.modules }).then((server) =>
    server.stop(),
  );
  await expect(start).rejects.toBeInstanceOf(MigrationFailed);
  const error = await start.catch((failure: unknown) => failure);
  const recorded = await recordModuleStartFailure(orm, error, {
    release: testLiveImage.release,
    packages: [broken, healthy],
  });

  expect(recorded).toBe(true);
  expect((await orm.execute(sql`select * from module_off`)).rows).toMatchObject([
    {
      module_id: broken.moduleId,
      cause: "stopped_working",
      reason: "migration_failed",
      detail: "JOURNAL_APPLY_FAILED 42P07",
      digest: broken.digest,
      release: testLiveImage.release,
    },
  ]);
  const retry = await loadLive(live);
  expect(retry.modules.map(({ definition }) => definition.id)).toEqual([healthy.moduleId]);
  await expectReady(databaseUrl, retry.modules);
});

test("names and records the module whose create throws during start", async ({
  orm,
  databaseUrl,
}) => {
  const cause = new Error("boom");
  const definition = defineModule({
    id: "acme.broken",
    version: "0.1.0",
    sdkRange: SDK_VERSION,
    dependsOn: [],
    create() {
      throw cause;
    },
  });

  const start = startTestBroccoliServer(databaseUrl, { modules: [{ definition }] }).then((server) =>
    server.stop(),
  );
  const error = await start.catch((failure: unknown) => failure);

  expect(error).toBeInstanceOf(ModuleDefinitionInvalid);
  expect(error).toMatchObject({
    message: "Module acme.broken: could not be created.",
    cause,
  });
  await expect(
    recordModuleStartFailure(orm, error, {
      release: testLiveImage.release,
      packages: [{ moduleId: definition.id, digest: "x" }],
    }),
  ).resolves.toBe(true);
  expect((await orm.execute(sql`select module_id, reason from module_off`)).rows).toEqual([
    { module_id: definition.id, reason: "start_failed" },
  ]);
});

test("writes no off row for a temporary package migration failure", async ({ orm }) => {
  const moduleId = "acme.healthy";
  const error = new MigrationFailed({
    journal: "__acme_migrations",
    moduleId,
    reason: "JOURNAL_APPLY_FAILED",
    sqlState: "40P01",
  });

  const recorded = await recordModuleStartFailure(orm, error, {
    release: testLiveImage.release,
    packages: [{ moduleId, digest: "x" }],
  });

  expect(recorded).toBe(false);
  expect((await orm.execute(sql`select module_id from module_off`)).rows).toEqual([]);
});

test("writes no off row for a package migration failure without a SQLSTATE", async ({ orm }) => {
  const moduleId = "acme.healthy";
  const error = new MigrationFailed({
    journal: "__acme_migrations",
    moduleId,
    reason: "JOURNAL_APPLY_FAILED",
  });

  const recorded = await recordModuleStartFailure(orm, error, {
    release: testLiveImage.release,
    packages: [{ moduleId, digest: "x" }],
  });

  expect(recorded).toBe(false);
  expect((await orm.execute(sql`select module_id from module_off`)).rows).toEqual([]);
});

test(
  "loads a new digest of a stopped module and clears its off row",
  { timeout: 90_000 },
  async ({ live, orm }) => {
    const previous = await storeSandboxExample(live);
    await seedBuildApproval(orm, [previous.entry.digest], confirmedBuild());
    await orm.execute(sql`
      insert into module_off (module_id, cause, reason, digest, release)
      values (${previous.entry.moduleId}, 'stopped_working', 'start_failed',
        ${previous.entry.digest}, ${testLiveImage.release})
    `);
    const next = await storeSandboxExample(live, "0.1.1");
    await seedBuildApproval(orm, [next.entry.digest], confirmedBuild(2n));

    const { modules } = await loadLive(live);

    expect(modules.map(({ web }) => web?.digest)).toEqual([next.entry.digest]);
    expect((await orm.execute(sql`select module_id from module_off`)).rows).toEqual([]);
  },
);

test("loads a package again when its stopped row is from another release", async ({
  live,
  orm,
}) => {
  const candidate = migrationPackage("acme.recovered");
  await storedCandidate(live, candidate);
  await seedBuildApproval(orm, [candidate.digest], confirmedBuild());
  await orm.execute(sql`
    insert into module_off (module_id, cause, reason, digest, release)
    values (${candidate.moduleId}, 'stopped_working', 'migration_failed',
      ${candidate.digest}, '0.0.1')
  `);

  const { modules } = await loadLive(live);

  expect(modules.map(({ web }) => web?.digest)).toEqual([candidate.digest]);
  expect((await orm.execute(sql`select module_id from module_off`)).rows).toEqual([]);
});

test("a core migration failure writes no off row", async ({ live, orm, databaseUrl }) => {
  const candidate = migrationPackage("acme.healthy");
  await storedCandidate(live, candidate);
  await seedBuildApproval(orm, [candidate.digest], confirmedBuild());
  const { modules } = await loadLive(live);
  await orm.execute(sql`
    delete from drizzle.__drizzle_migrations
    where id = (select min(id) from drizzle.__drizzle_migrations)
  `);

  const start = startTestBroccoliServer(databaseUrl, { modules }).then((server) => server.stop());
  await expect(start).rejects.toBeInstanceOf(MigrationFailed);
  await expect(start).rejects.toMatchObject({
    moduleId: undefined,
    reason: "KNOWN_MIGRATION_NOT_APPLIED",
  });
  const error = await start.catch((failure: unknown) => failure);

  await expect(
    recordModuleStartFailure(orm, error, {
      release: testLiveImage.release,
      packages: [candidate],
    }),
  ).resolves.toBe(false);
  expect((await orm.execute(sql`select module_id from module_off`)).rows).toEqual([]);
});

test("leaves an admin-off built-in module out of the loaded modules", async ({ live, orm }) => {
  const builtIn = optionalModules({ timeOff: true, expenses: false, inventory: false });
  await orm.execute(sql`
    insert into module_off (module_id, cause) values ('timeOff', 'turned_off_by_admin')
  `);

  const { modules, catalogue } = await loadLive(live, builtIn);

  expect(modules).toEqual([]);
  expect(catalogue).toEqual([
    { moduleId: "timeOff", origin: "built_in_module", dependsOn: builtIn[0]!.definition.dependsOn },
  ]);
});

test(
  "starts with the remaining package when an off module has applied migrations",
  { timeout: 90_000 },
  async ({ live, orm, databaseUrl }) => {
    const off = await storeSandboxExample(live);
    const healthy = migrationPackage("acme.healthy");
    await storedCandidate(live, healthy);
    await seedBuildApproval(orm, [off.entry.digest, healthy.digest], confirmedBuild());
    const first = await loadLive(live);
    await expectReady(databaseUrl, first.modules);
    await orm.execute(sql`
      insert into module_off (module_id, cause)
      values (${off.entry.moduleId}, 'turned_off_by_admin')
    `);

    const next = await loadLive(live);

    expect(next.modules.map(({ definition }) => definition.id)).toEqual([healthy.moduleId]);
    await expectReady(databaseUrl, next.modules);
    expect((await orm.execute(sql`select id from drizzle.__example_migrations`)).rows).toHaveLength(
      exampleJournal().length,
    );
  },
);

async function loadLive(
  { dependencies: { orm, logger } }: SandboxLive,
  builtIn?: OptionalModule[],
) {
  const loaded = await loadLiveBuildPackages({
    orm,
    logger,
    dataDir: await tempSandboxFolder(),
    ...testLiveImage,
    builtIn,
  });
  onTestFinished(loaded.removeStaging);
  return loaded;
}

async function expectReady(databaseUrl: string, modules: OptionalModule[]) {
  const server = await startTestBroccoliServer(databaseUrl, { modules });
  try {
    expect(await waitForStartup(server)).toMatchObject({ status: "ready" });
  } finally {
    await server.stop();
  }
}
