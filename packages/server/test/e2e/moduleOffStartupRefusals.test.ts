import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { sql } from "drizzle-orm";
import { loadLiveBuildPackages, type OptionalModule } from "@getbroccoli/api";
import { migrationPackage, storedCandidate } from "@getbroccoli/api/testing";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import { onTestFinished } from "vitest";

import {
  confirmedBuild,
  createBrowser,
  digestOf,
  expect,
  type SandboxLive,
  sandboxTest as test,
  seedBuildApproval,
  startTestBroccoliServer,
  tempSandboxFolder,
  testLiveImage,
  TestSeed,
  TEST_OWNER,
  waitForStartup,
  WEB_SDK_VERSION,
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

test("leaves out the frozen Example package built for SDK 0.1", async ({
  live,
  orm,
  databaseUrl,
}) => {
  const example = frozenExample("example-compatible.tgz");
  const healthy = migrationPackage("acme.healthy");
  await storedCandidate(live, {
    moduleId: example.moduleId,
    version: example.version,
    digest: example.digest,
    bytes: example.bytes,
    manifest: { sdk: example.sdk, webSdk: example.webSdk, dependsOn: [] },
  });
  await storedCandidate(live, healthy);
  await seedBuildApproval(orm, [example.digest, healthy.digest], confirmedBuild());
  await new TestSeed(orm).passwordFor(live.owner.user!.userId, TEST_OWNER.password);

  const { modules, refused } = await loadLive(live);

  expect(modules.map(({ definition }) => definition.id)).toEqual([healthy.moduleId]);
  expect(refused).toHaveLength(1);
  expect(refused[0]).toMatchObject({
    moduleId: example.moduleId,
    reason: "SDK_RANGE_UNMET",
  });
  expect(refused[0]!.message).toContain("its SDK range doesn't include this server's SDK");
  expect((await orm.execute(sql`select * from module_off`)).rows).toMatchObject([
    {
      module_id: example.moduleId,
      cause: "stopped_working",
      reason: "sdk_range_unmet",
      detail: "SDK_RANGE_UNMET",
      digest: example.digest,
    },
  ]);
  const server = await startTestBroccoliServer(databaseUrl, { modules });
  try {
    expect(await waitForStartup(server)).toMatchObject({ status: "ready" });
    const browser = createBrowser(server.url);
    expect((await browser.post("/api/auth/sign-in/email", TEST_OWNER)).status).toBe(200);
    const response = await browser.graphql("{ __typename }");
    expect(await response.json()).toEqual({ data: { __typename: "Query" } });
  } finally {
    await server.stop();
  }
});

test("leaves out the frozen Example package pinned to an older web SDK", async ({
  live,
  orm,
  databaseUrl,
}) => {
  const example = frozenExample("example-web-sdk-pinned.tgz");
  const healthy = migrationPackage("acme.healthy");
  await storedCandidate(live, {
    moduleId: example.moduleId,
    version: example.version,
    digest: example.digest,
    bytes: example.bytes,
    manifest: { sdk: example.sdk, webSdk: example.webSdk, dependsOn: [] },
  });
  await storedCandidate(live, healthy);
  await seedBuildApproval(orm, [example.digest, healthy.digest], confirmedBuild());
  await new TestSeed(orm).passwordFor(live.owner.user!.userId, TEST_OWNER.password);

  const { modules, refused } = await loadLive(live);

  expect(modules.map(({ definition }) => definition.id)).toEqual([healthy.moduleId]);
  expect(refused).toHaveLength(1);
  expect(refused[0]).toMatchObject({
    moduleId: example.moduleId,
    reason: "WEB_SDK_RANGE_UNMET",
  });
  expect(refused[0]!.message).toContain(WEB_SDK_VERSION);
  expect((await orm.execute(sql`select * from module_off`)).rows).toMatchObject([
    {
      module_id: example.moduleId,
      cause: "stopped_working",
      reason: "sdk_range_unmet",
      detail: "WEB_SDK_RANGE_UNMET",
      digest: example.digest,
    },
  ]);
  const server = await startTestBroccoliServer(databaseUrl, { modules });
  try {
    expect(await waitForStartup(server)).toMatchObject({ status: "ready" });
    const browser = createBrowser(server.url);
    expect((await browser.post("/api/auth/sign-in/email", TEST_OWNER)).status).toBe(200);
    const response = await browser.graphql("{ __typename }");
    expect(await response.json()).toEqual({ data: { __typename: "Query" } });
  } finally {
    await server.stop();
  }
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

type FrozenExample = {
  path: string;
  moduleId: string;
  version: string;
  digest: string;
  sdk: string;
  webSdk: string;
  bytes: Buffer;
};

const fixtures = new URL("../fixtures/sdkCompatibility/", import.meta.url);

/** Reads the named frozen Example archive and checks the fixtures against this host. */
function frozenExample(file: string): FrozenExample {
  const provenance = /```provenance\n([\s\S]*?)```/.exec(
    readFileSync(new URL("README.md", fixtures), "utf8"),
  )?.[1];
  if (!provenance) throw new Error("Missing provenance block in the frozen Example fixtures");
  const examples = new Map<string, FrozenExample>();
  let builtSdk: string | undefined;
  let builtWebSdk: string | undefined;
  for (const line of provenance.trim().split("\n")) {
    const [name, ...fields] = line.split(/\s+/);
    if (name === "base") {
      expect(fields[0]).toMatch(/^[0-9a-f]{40}$/);
      continue;
    }
    if (name === "builtSdk") {
      builtSdk = fields[0];
      continue;
    }
    if (name === "builtWebSdk") {
      builtWebSdk = fields[0];
      continue;
    }
    const [digest, sdk, webSdk, moduleId, version] = fields;
    if (!name || !digest || !sdk || !webSdk || !moduleId || !version) {
      throw new Error(`Invalid provenance line: ${line}`);
    }
    const path = fileURLToPath(new URL(name, fixtures));
    const bytes = readFileSync(path);
    expect(digestOf(bytes)).toBe(digest);
    const manifest = JSON.parse(
      execFileSync("tar", ["-xOzf", path, "broccoli-module.json"], { encoding: "utf8" }),
    ) as { id: string; version: string; sdk: string; webSdk: string };
    expect(manifest).toMatchObject({ id: moduleId, version, sdk, webSdk });
    examples.set(name, { path, moduleId, version, digest, sdk, webSdk, bytes });
  }
  if (!builtSdk || !builtWebSdk) {
    throw new Error("Missing built SDK versions in the provenance block");
  }
  expect(builtSdk).not.toBe(SDK_VERSION);
  expect(builtWebSdk).not.toBe(WEB_SDK_VERSION);
  const compatible = examples.get("example-compatible.tgz");
  const pinned = examples.get("example-web-sdk-pinned.tgz");
  if (!compatible || !pinned) {
    throw new Error("Missing frozen Example archives in the provenance block");
  }
  expect(admits(compatible.sdk, SDK_VERSION)).toBe(false);
  expect(admits(compatible.webSdk, WEB_SDK_VERSION)).toBe(true);
  expect(admits(pinned.sdk, SDK_VERSION)).toBe(false);
  expect(admits(pinned.webSdk, WEB_SDK_VERSION)).toBe(false);
  const selected = examples.get(file);
  if (!selected) throw new Error(`Missing frozen Example archive ${file}`);
  return selected;
}

function admits(range: string, version: string): boolean {
  const caret = /^\^0\.1\.(\d+)$/.exec(range);
  if (caret) {
    const running = /^0\.1\.(\d+)$/.exec(version);
    return running !== null && Number(running[1]) >= Number(caret[1]);
  }
  if (/^\d+\.\d+\.\d+$/.test(range)) return range === version;
  throw new Error(`Unsupported version range: ${range}`);
}
