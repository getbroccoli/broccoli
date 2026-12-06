import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import type { Orm } from "@broccoli/sdk/db";

import {
  claimFreshPackageRun,
  configuredCandidateAdmission,
  demoSandbox,
  expect,
  fileStorage,
  modulePackages,
  sandboxRows,
  sandboxTest as test,
  SYSTEM,
  type SandboxLive,
  SYSTEM,
} from "#test/support";
// eslint-disable-next-line boundaries/no-unknown-dependencies -- Use Example's test-only packager without a runtime dependency from the API to Example.
import { buildExampleVersion } from "../../../../../module-example/test/support/buildExampleVersion";
import { createSandboxService } from "../app";
import { sandboxes, sandboxRuns } from "../db";
import { sandboxDatabaseName } from "../domain";

const image = "sha256:" + "1".repeat(64);
const resetRequired = { code: "CONFLICT", message: expect.stringMatching(/\breset\b/i) as string };
const startFailed = { state: "FAILED", failure: "START_FAILED" } as const;
const marker = "select to_regclass('reset_marker') as marker";

let example: { bytes: Buffer; digest: string };
let nextExample: typeof example;
beforeAll(() => {
  using base = buildExampleVersion({ version: "0.1.0" });
  using compatible = buildExampleVersion({ version: "0.1.1", addMigration: true });
  example = { bytes: readFileSync(base.path), digest: base.digest };
  nextExample = { bytes: readFileSync(compatible.path), digest: compatible.digest };
}, 60_000);

test.for(["missing", "foreign"] as const)(
  "asks to upload a %s package before starting",
  async (which, { orm, live }) => {
    const id =
      which === "missing"
        ? randomUUID()
        : (await storeExample(orm, live, { connection: randomUUID() })).packageId;
    await expect(
      live.service.start(live.agent, { ...demoSandbox, packageIds: [id] }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Upload this package first.",
    });
    expect(live.admissionCalls).toBe(0);
    expect(await orm.select().from(sandboxes)).toEqual([]);
  },
);

test("refuses two versions of one module in a build", async ({ orm, live }) => {
  const first = await storeExample(orm, live);
  const second = await storeExample(orm, live, { next: true });
  await expect(
    live.service.start(live.agent, {
      ...demoSandbox,
      packageIds: [first.packageId, second.packageId],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "A build runs one version of each module.",
  });
  expect(live.admissionCalls).toBe(0);
  expect(await orm.select().from(sandboxes)).toEqual([]);
});

test("lists the agent's own uploads newest first", async ({ orm, live }) => {
  const first = await storeExample(orm, live);
  await storeExample(orm, live, { connection: randomUUID() });
  const second = await storeExample(orm, live, { next: true });
  expect(await live.service.listPackages(live.agent)).toEqual([second, first]);
});

test("lists every connection's uploads to the owner's session", async ({ orm, live }) => {
  const first = await storeExample(orm, live);
  const second = await storeExample(orm, live, { connection: randomUUID(), next: true });
  expect(await live.service.listPackages(live.owner)).toEqual([second, first]);
});

test("the owner sees only the newest 100 uploads", async ({ live, orm }) => {
  await storeExample(orm, live);
  const [first] = await orm.select().from(modulePackages);
  const newer = Array.from({ length: 100 }, (_, i) => ({
    ...first!,
    id: randomUUID(),
    viaAgentConnection: randomUUID(),
    submittedAt: new Date(+first!.submittedAt + i + 1),
  }));
  await orm.insert(modulePackages).values(newer);
  expect((await live.service.listPackages(live.owner)).map((row) => row.packageId)).toEqual(
    newer.reverse().map((row) => row.id),
  );
});

test.for(["start", "startStored", "update", "reset"] as const)(
  "a refused %s leaves sandboxes, runs and queued work unchanged",
  async (action, { live, orm }) => {
    const { packageId } = await storeExample(orm, live);
    let now = new Date("2026-01-15T10:00:00Z");
    const clock = () => now;
    const service = createSandboxService({ ...live.dependencies, clock });
    let sandboxId = "";
    if (action === "startStored" || action === "reset") {
      const admitted = createSandboxService({
        ...live.dependencies,
        clock,
        admission: { requireAdmitted: () => Promise.resolve() },
      });
      const first = await admitted.start(live.agent, { ...demoSandbox, packageIds: [packageId] });
      sandboxId = first.sandboxId;
      if (action === "startStored") await live.end(first.runId);
    } else if (action === "update") {
      sandboxId = (await service.start(live.agent, demoSandbox)).sandboxId;
    }
    const before = await snapshot(orm);
    now = new Date(+now + 1000);
    const input = { sandboxId, packageIds: [packageId] };
    const call = () => {
      if (action === "start")
        return service.start(live.agent, { ...demoSandbox, packageIds: [packageId] });
      if (action === "startStored") return service.startStored(live.agent, { sandboxId });
      if (action === "reset") return service.reset(live.agent, { sandboxId });
      return service.update(live.agent, input);
    };

    await expect(call()).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: "Sandboxes can't run uploaded modules yet.",
    });
    expect(live.admissionCalls).toBe(1);
    expect(await snapshot(orm)).toEqual(before);
  },
);

test("starts, updates, resets and restarts a demo build without checking candidate admission", async ({
  live,
}) => {
  const { sandboxId } = await live.start();
  await live.service.update(live.agent, { sandboxId, packageIds: [] });
  await live.service.reset(live.agent, { sandboxId });
  await live.service.stop(live.agent, { sandboxId });
  await live.service.startStored(live.agent, { sandboxId });
  expect(live.admissionCalls).toBe(0);
});

test("update refuses to replace a fresh claim before first READY", async ({ live, orm }) => {
  const { claim, service, control } = await claimFreshPackageRun(live, image);
  const input = { sandboxId: claim.sandboxId, packageIds: [] };
  const secrets = await control.readRunSecrets(SYSTEM, claim.credential);
  const before = await snapshot(orm);
  await expect(service.update(live.agent, input)).rejects.toMatchObject(resetRequired);
  expect(await snapshot(orm)).toEqual(before);
  expect(await control.readRunSecrets(SYSTEM, claim.credential)).toEqual(secrets);
  expect(await sandboxRows(secrets!.databaseUrl, "select 1 as value")).toEqual([{ value: 1 }]);
});

test.for(["Stop", "failure", "failure after ACK"])(
  "%s before first READY keeps the package database until an explicit Reset",
  async (ending, { live, orm, databaseUrl }) => {
    const { claim, service, control, receipt } = await claimFreshPackageRun(live, image);
    const { sandboxId, credential } = claim;
    const secrets = await control.readRunSecrets(SYSTEM, credential);
    await sandboxRows(secrets!.databaseUrl, "create table reset_marker(id int)");
    if (ending === "failure after ACK") {
      expect(await control.acknowledgeMigration(SYSTEM, credential, receipt)).toBe(true);
    }
    if (ending === "Stop") await service.stop(live.owner, { sandboxId });
    else expect(await control.reportRunState(SYSTEM, credential, startFailed)).toBe(true);
    await service.endLogin(SYSTEM, sandboxId);
    const occupant = ending === "Stop" ? await live.start() : undefined;
    const name = sandboxDatabaseName(sandboxId);
    const login = () =>
      orm.execute(sql`select rolcanlogin from pg_roles where rolname=${name}`).then((r) => r.rows);
    expect(await login()).toEqual([{ rolcanlogin: false }]);
    const before = await snapshot(orm);
    await expect
      .soft(service.update(live.agent, { sandboxId, packageIds: [] }))
      .rejects.toMatchObject(resetRequired);
    await expect(
      service.startStored(live.agent, {
        sandboxId,
        replaceRunId: occupant?.runId,
        ...(ending === "failure" ? { packageIds: [] } : {}),
      }),
    ).rejects.toMatchObject(resetRequired);
    expect(await snapshot(orm)).toEqual(before);

    expect(await login()).toEqual([{ rolcanlogin: false }]);
    // The test database administrator can inspect the fixture while the sandbox login is disabled.
    const inspection = new URL(databaseUrl);
    inspection.pathname = "/" + name;
    expect(await sandboxRows(inspection.href, marker)).toEqual([{ marker: "reset_marker" }]);

    if (occupant) await live.service.stop(live.owner, { sandboxId: occupant.sandboxId });
    const next = await service.reset(live.agent, { sandboxId });
    expect(next.runId).not.toBe(claim.id);
    await service.prepareRun(SYSTEM, next.runId);
    const fresh = await control.claim(SYSTEM, "AGENT", image);
    expect(fresh).toMatchObject({ id: next.runId, build: claim.build });
    expect(fresh!.migrationWitness?.preparationGeneration).toEqual(expect.any(String));
    expect(fresh!.migrationWitness!.preparationGeneration).not.toBe(receipt.preparationGeneration);
    const reopened = await control.readRunSecrets(SYSTEM, fresh!.credential);
    expect(await sandboxRows(reopened!.databaseUrl, marker)).toEqual([{ marker: null }]);
  },
);

test.for(["legacy", "acknowledged"])(
  "a stored start keeps the %s package database after READY and exact reclaim",
  async (kind, { live }) => {
    const { claim, service, control, receipt } = await claimFreshPackageRun(live, image);
    const { sandboxId, credential } = claim;
    const secrets = await control.readRunSecrets(SYSTEM, credential);
    await sandboxRows(secrets!.databaseUrl, "create table reset_marker(id int)");
    if (kind === "acknowledged") {
      expect(await control.acknowledgeMigration(SYSTEM, credential, receipt)).toBe(true);
    }
    expect(
      await control.reportRunState(SYSTEM, credential, { state: "READY", releaseIdentity: image }),
    ).toBe(true);
    const reclaimed = await control.claim(SYSTEM, "AGENT", image);
    expect(reclaimed?.id).toBe(claim.id);
    expect(reclaimed!.credential).not.toBe(credential);
    await service.stop(live.owner, { sandboxId });
    const next = await service.startStored(live.agent, { sandboxId });
    await service.prepareRun(SYSTEM, next.runId);
    const restarted = await control.claim(SYSTEM, "AGENT", image);
    expect(restarted?.id).toBe(next.runId);
    expect(restarted!.migrationWitness).toBeUndefined();
    const reused = await control.readRunSecrets(SYSTEM, restarted!.credential);
    expect(await sandboxRows(reused!.databaseUrl, marker)).toEqual([{ marker: "reset_marker" }]);
  },
);

test("a people build with a package requires the people slot's run sites", async ({
  live,
  orm,
}) => {
  const { packageId } = await storeExample(orm, live);
  const before = await snapshot(orm);
  const service = createSandboxService({
    ...live.dependencies,
    admission: configuredCandidateAdmission({
      mode: "self_hosted",
      agentSandboxRunUrl: "https://*.agent.example",
    }),
  });
  await expect(
    service.start(live.owner, {
      ...demoSandbox,
      slot: "PEOPLE",
      packageIds: [packageId],
    }),
  ).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message:
      "Candidate packages need the people slot's own run sites. Set SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL to an HTTPS wildcard under a public suffix you control, such as https://*.acme-sandbox.example.",
  });
  expect(await snapshot(orm)).toEqual(before);
});

test("the owner starts a people build with the selected package on its own run sites", async ({
  live,
  orm,
}) => {
  const { packageId, module, version, digest } = await storeExample(orm, live);
  const service = createSandboxService({
    ...live.dependencies,
    admission: configuredCandidateAdmission({
      mode: "self_hosted",
      peopleSandboxRunUrl: "https://*.people.example",
    }),
  });
  const run = await service.start(live.owner, {
    ...demoSandbox,
    slot: "PEOPLE",
    packageIds: [packageId],
  });
  expect(run.state).toBe("PREPARING");
  expect((await service.read(live.owner, run.sandboxId)).packages).toEqual([
    { module, version, digest },
  ]);
});

const settingsMode = "LIVE_SETTINGS_WITH_DEMO_PEOPLE";
const builtInOnly = {
  code: "UNAVAILABLE",
  message: "Live settings with demo people require the built-in build.",
};
const dedicatedSites = configuredCandidateAdmission({
  mode: "self_hosted",
  publicUrl: "https://live.test",
  peopleSandboxRunUrl: "https://*.people.test",
  agentSandboxRunUrl: "https://*.runs.test",
});

test.for(["PEOPLE", "AGENT"] as const)(
  "a dedicated %s slot refuses an uploaded build with live settings",
  async (slot, { live, orm }) => {
    const { packageId } = await storeExample(orm, live);
    const service = createSandboxService({ ...live.dependencies, admission: dedicatedSites });
    const caller = slot === "PEOPLE" ? live.owner : live.agent;
    const before = await snapshot(orm);
    await expect(
      service.start(caller, {
        ...demoSandbox,
        slot,
        startingData: settingsMode,
        packageIds: [packageId],
      }),
    ).rejects.toMatchObject(builtInOnly);
    expect(await snapshot(orm)).toEqual(before);
  },
);

test.for(["explicit start", "inherited start", "update", "reset"] as const)(
  "a packaged %s leaves the stored live-settings sandbox and its queue unchanged",
  async (action, { live, orm }) => {
    const { packageId } = await storeExample(orm, live);
    const service = createSandboxService({ ...live.dependencies, admission: dedicatedSites });
    const inherited = action === "inherited start" || action === "reset";
    const first = await service.start(
      live.agent,
      inherited
        ? { ...demoSandbox, packageIds: [packageId] }
        : { ...demoSandbox, startingData: settingsMode },
    );
    // Model a previously stored sandbox whose package was admitted before the restriction.
    if (inherited)
      await orm
        .update(sandboxes)
        .set({ startingData: settingsMode, preparedAt: new Date("2026-01-15T10:00:00Z") })
        .where(eq(sandboxes.id, first.sandboxId));
    if (action === "inherited start" || action === "explicit start")
      await service.stop(live.agent, first);
    const before = await snapshot(orm);
    const input = { sandboxId: first.sandboxId, packageIds: [packageId] };
    const call = () => {
      if (action === "update") return service.update(live.agent, input);
      if (action === "reset") return service.reset(live.agent, first);
      return service.startStored(live.agent, inherited ? first : input);
    };
    await expect(call()).rejects.toMatchObject(builtInOnly);
    expect(await snapshot(orm)).toEqual(before);
  },
);

test("a stale packaged live-settings run fails before allocation, export or launch", async ({
  live,
  orm,
}) => {
  const { packageId } = await storeExample(orm, live);
  const databases = live.dependencies.databases;
  const allocate = vi.fn(databases.create.bind(databases));
  const exportLiveSettings = vi.fn(live.dependencies.exportLiveSettings);
  const run = vi.fn(() => Promise.resolve({ code: 0, signal: null }));
  const service = createSandboxService({
    ...live.dependencies,
    admission: dedicatedSites,
    databases: { ...databases, create: allocate },
    exportLiveSettings,
    prepareLauncher: { run },
  });
  const first = await service.start(live.agent, { ...demoSandbox, packageIds: [packageId] });
  await orm
    .update(sandboxes)
    .set({ startingData: settingsMode })
    .where(eq(sandboxes.id, first.sandboxId));
  await service.prepareRun(SYSTEM, first.runId);
  expect(allocate).not.toHaveBeenCalled();
  expect(exportLiveSettings).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
  expect((await service.read(live.agent, first.sandboxId)).run).toMatchObject({ state: "FAILED" });
  expect(await live.dependencies.databases.sizeBytes(first.sandboxId)).toBeNull();
  expect(await live.control.claim(SYSTEM, "AGENT")).toBeNull();
});

async function snapshot(orm: Orm) {
  return {
    sandboxes: await orm.select().from(sandboxes).orderBy(sandboxes.id),
    runs: await orm.select().from(sandboxRuns).orderBy(sandboxRuns.id),
    jobs: (await orm.execute(sql`select id, name, data from pgboss.job order by id`)).rows,
  };
}

async function storeExample(
  orm: Orm,
  live: SandboxLive,
  options: { connection?: string; next?: boolean } = {},
) {
  const { bytes, digest } = options.next ? nextExample : example;
  const fileId = await fileStorage.storeFile(orm, {
    content: bytes,
    mimeType: "application/gzip",
  });
  const packageId = randomUUID();
  const version = options.next ? "0.1.1" : "0.1.0";
  const userId = live.owner.user!.userId;
  const viaAgentConnection = options.connection ?? live.agent.agentConnection!.id;
  const submittedAt = new Date(options.next ? "2026-01-02T00:00:00Z" : "2026-01-01T00:00:00Z");
  const fields = { module: "acme.example", version, digest, submittedAt, viaAgentConnection };
  await orm.insert(modulePackages).values({
    ...fields,
    id: packageId,
    submittedBy: userId,
    fileId,
    manifest: { sdk: "^0.1.0", webSdk: "^0.1.4", dependsOn: [] },
  });
  return { ...fields, packageId, submittedBy: { userId, displayName: "User" } };
}
