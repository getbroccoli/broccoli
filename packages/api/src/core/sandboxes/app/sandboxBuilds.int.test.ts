import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll } from "vitest";
import { sql } from "drizzle-orm";
import type { Orm } from "@broccoli/sdk/db";

import {
  configuredCandidateAdmission,
  demoSandbox,
  expect,
  fileStorage,
  modulePackages,
  sandboxTest as test,
  type SandboxLive,
} from "#test/support";
// eslint-disable-next-line boundaries/no-unknown-dependencies -- Use Example's test-only packager without a runtime dependency from the API to Example.
import { buildExampleVersion } from "../../../../../module-example/test/support/buildExampleVersion";
import { createSandboxService } from "../app";
import { sandboxes, sandboxRuns } from "../db";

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

test("a people build with a package requires the people slot's run sites", async ({
  live,
  orm,
}) => {
  const { packageId } = await storeExample(orm, live);
  const service = createSandboxService({
    ...live.dependencies,
    admission: configuredCandidateAdmission({
      mode: "self_hosted",
      agentSandboxRunUrl: "https://*.agent.example",
    }),
  });
  await expect(
    service.start(live.owner, { ...demoSandbox, slot: "PEOPLE", packageIds: [packageId] }),
  ).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message:
      "Candidate packages need the people slot's own run sites. Set SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL to an HTTPS wildcard under a public suffix you control, such as https://*.acme-sandbox.example.",
  });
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
