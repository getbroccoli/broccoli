import { sql } from "drizzle-orm";
import { loadLiveBuildPackages, type OptionalModule } from "@getbroccoli/api";
import { migrationPackage, storedCandidate } from "@getbroccoli/api/testing";
import { onTestFinished } from "vitest";

import {
  confirmedBuild,
  expect,
  type SandboxLive,
  sandboxTest as test,
  seedBuildApproval,
  startTestBroccoliServer,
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

async function loadLive({ dependencies: { orm, logger } }: SandboxLive) {
  const loaded = await loadLiveBuildPackages({
    orm,
    logger,
    dataDir: await tempSandboxFolder(),
    ...testLiveImage,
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
