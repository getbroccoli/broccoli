import { sql } from "drizzle-orm";
import {
  loadLiveBuildPackages,
  MigrationFailed,
  ModuleDefinitionInvalid,
  recordModuleStartFailure,
  type OptionalModule,
} from "@getbroccoli/api";
import { migrationPackage, storedCandidate } from "@getbroccoli/api/testing";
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

test("records an unmet SDK range and starts with the other package", async ({
  live,
  orm,
  databaseUrl,
}) => {
  const incompatible = migrationPackage("acme.incompatible", "none", { sdk: "^99.0.0" });
  const healthy = migrationPackage("acme.healthy");
  await storedCandidate(live, incompatible);
  await storedCandidate(live, healthy);
  await seedBuildApproval(orm, [incompatible.digest, healthy.digest], confirmedBuild());

  const { modules } = await loadLive(live);

  expect(modules.map(({ definition }) => definition.id)).toEqual([healthy.moduleId]);
  expect((await orm.execute(sql`select * from module_off`)).rows).toMatchObject([
    {
      module_id: incompatible.moduleId,
      cause: "stopped_working",
      reason: "sdk_range_unmet",
      detail: "SDK_RANGE_UNMET",
      digest: incompatible.digest,
      release: testLiveImage.release,
    },
  ]);
  await expectReady(databaseUrl, modules);
});

test("leaves out and records a refused package from supervised start digests", async ({
  live,
  orm,
}) => {
  const incompatible = migrationPackage("acme.incompatible", "none", { sdk: "^99.0.0" });
  const healthy = migrationPackage("acme.healthy");
  await storedCandidate(live, incompatible);
  await storedCandidate(live, healthy);
  const options = {
    orm,
    logger: live.dependencies.logger,
    dataDir: await tempSandboxFolder(),
    ...testLiveImage,
    digests: [incompatible.digest, healthy.digest],
  };

  const loaded = await loadLiveBuildPackages(options);
  onTestFinished(loaded.removeStaging);

  expect(loaded.modules.map(({ definition }) => definition.id)).toEqual([healthy.moduleId]);
  expect((await orm.execute(sql`select * from module_off`)).rows).toMatchObject([
    {
      module_id: incompatible.moduleId,
      cause: "stopped_working",
      reason: "sdk_range_unmet",
      digest: incompatible.digest,
    },
  ]);
});

test("leaves out a refused package before the module_off table exists", async ({ live, orm }) => {
  const incompatible = migrationPackage("acme.incompatible", "none", { sdk: "^99.0.0" });
  const healthy = migrationPackage("acme.healthy");
  await storedCandidate(live, incompatible);
  await storedCandidate(live, healthy);
  await seedBuildApproval(orm, [incompatible.digest, healthy.digest], confirmedBuild());
  await orm.execute(sql`drop table module_off`);

  const { modules } = await loadLive(live);

  expect(modules.map(({ definition }) => definition.id)).toEqual([healthy.moduleId]);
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

test("leaves out a package that needs a refused package", async ({ live, orm }) => {
  const incompatible = migrationPackage("acme.incompatible", "none", { sdk: "^99.0.0" });
  const dependent = migrationPackage("acme.dependent", "none", {
    dependsOn: [incompatible.moduleId],
  });
  await storedCandidate(live, incompatible);
  await storedCandidate(live, dependent);
  await seedBuildApproval(orm, [dependent.digest, incompatible.digest], confirmedBuild());

  const { modules, catalogue } = await loadLive(live);

  expect(modules).toEqual([]);
  expect(catalogue).toEqual([
    {
      moduleId: dependent.moduleId,
      origin: "agent_built_module",
      dependsOn: [incompatible.moduleId],
    },
    { moduleId: incompatible.moduleId, origin: "agent_built_module", dependsOn: [] },
  ]);
  expect((await orm.execute(sql`select module_id from module_off`)).rows).toEqual([
    { module_id: incompatible.moduleId },
  ]);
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
  const builtIn = optionalModules({ timeOff: true });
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
      2,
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
