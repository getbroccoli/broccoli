import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { expect, inject, onTestFinished } from "vitest";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";

import { createLiveSettingsExporter } from "../../src/sandboxSeed";
import { modulePackageCatalog, modulePackages } from "../../src/modules/modulePackages";
import { PUBLIC_SUFFIX_SITES } from "../../src/core/sandboxSites";
import { createJobRunner } from "../../src/core/jobs";
import { createLogger } from "../../src/core/logger";
import {
  buildDigest,
  configuredCandidateAdmission,
  sandboxJobs,
  sandboxRuns,
  selfHostedSlots,
  createSandboxService,
  createPostgresSandboxDatabases,
  createProcessPrepareLauncher,
  createSlotControlService,
  type SandboxDatabases,
} from "../../src/core/sandboxes";
import { test } from "./fixture";
import { domainEvents } from "./domainEvents";
import { createTestDatabase } from "./testDatabases";
import { connectDatabase } from "../../src/core/db";
import { WRITE_SCOPES, seedAgentConnection } from "./seedAgentConnection";
import { emptyEmployeeDirectory, SYSTEM } from "./testSecurityContext";
import { migrationPackage } from "./migrationPackage";
import { fileStorage, owners } from "./statelessServices";
import { TEST_SECRET_BOX } from "./testSecretBox";
import { connectAgent, registerAgentClient } from "./agentClient";
import { TestEnv, TEST_OWNER } from "./testEnv";
import { TestSeed } from "./testSeed";

export const demoSandbox = {
  name: "Demo company",
  packageIds: [],
  slot: "AGENT",
  startingData: "DEMO_DATA",
} as const;
export const sandboxTest = test.extend<{ live: SandboxLive; databaseUrl: string; orm: Orm }>({
  // The live database must outlast the runner and control socket's onTestFinished hooks.
  // eslint-disable-next-line no-empty-pattern -- Vitest reads fixture dependencies from this pattern.
  databaseUrl: async ({}, use) => {
    const db = await createTestDatabase(inject("testRun"));
    onTestFinished(() => db.drop());
    await use(db.url);
  },
  orm: async ({ databaseUrl }, use) => {
    const db = connectDatabase(databaseUrl, createLogger("silent"));
    onTestFinished(() => db.close());
    await use(db.orm);
  },
  live: async ({ orm, databaseUrl }, use) => {
    await use(await sandboxLive(orm, databaseUrl, await new TestSeed(orm).owner()));
  },
});

/** MCP and upload routes backed by the same live database, with prepare jobs driven by the test. */
export const sandboxAgentTest = sandboxTest.extend<{
  env: TestEnv;
  databaseUrl: string;
  live: SandboxLive;
  slotAgent: Awaited<ReturnType<typeof connectSlotAgent>>;
}>({
  // eslint-disable-next-line no-empty-pattern -- Vitest reads fixture dependencies from this pattern.
  env: async ({}, use) => {
    const env = await TestEnv.start();
    onTestFinished(() => env.stop());
    await use(env);
  },
  databaseUrl: async ({ env }, use) => {
    await use(env.db.url);
  },
  live: async ({ orm, databaseUrl }, use) => {
    const owner = await new TestSeed(orm).owner({ password: TEST_OWNER.password });
    await use(await sandboxLive(orm, databaseUrl, owner));
  },
  slotAgent: async ({ env, live }, use) => {
    const slotFolder = join(env.dataDir, "agent-slot");
    await mkdir(slotFolder);
    const slot = selfHostedSlots({
      admission: live.dependencies.admission,
      slots: [{ slot: "AGENT", slotFolder, port: 0 }],
      packages: modulePackageCatalog,
      release: live.dependencies.release,
      prepareCommand: [process.execPath, "-e", "process.exit(0)"],
    });
    await env.restart({
      sandboxSlots: {
        sandboxes: (core) =>
          createSandboxService({ ...live.dependencies, transact: core.transact }),
        readouts: slot.readouts,
        slots: (core) => ({ ...slot.slots(core), jobs: {} }),
      },
    });
    await use(await connectSlotAgent(env));
  },
});

async function connectSlotAgent(env: TestEnv) {
  const { browser, user } = await env.signIn(TEST_OWNER);
  const clientId = await registerAgentClient(env, "Sandbox developer");
  const { accessToken } = await connectAgent(env, browser, {
    clientId,
    scope: "broccoli:read broccoli:write offline_access",
  });
  return { browser, user, clientId, accessToken };
}

export function testSandboxDatabases(databaseServerUrl: string): SandboxDatabases {
  const url = new URL(databaseServerUrl);
  const databases = createPostgresSandboxDatabases({
    server: { host: url.hostname, port: Number(url.port || 5432) },
    dataFolder: tmpdir(),
    admin: () =>
      Promise.resolve({
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password) || undefined,
      }),
  });
  const ids = new Set<string>();
  onTestFinished(async () => {
    for (const id of ids) await databases.drop(id);
  });
  return {
    ...databases,
    freeBytes: () => Promise.resolve(Number.MAX_SAFE_INTEGER),
    create: async (id, password) => {
      ids.add(id);
      await databases.create(id, password);
    },
  };
}

async function sandboxLive(orm: Orm, databaseUrl: string, owner: SecurityContext) {
  const { transact, events } = domainEvents(orm);
  const { userId } = owner.user!;
  const { connectionId } = await seedAgentConnection(orm, { userId, scopes: WRITE_SCOPES });
  const agent = PrincipalSecurityContext.user(owner.user!, emptyEmployeeDirectory, {
    agentConnection: { id: connectionId, scopes: new Set(WRITE_SCOPES) },
  });
  const logger = createLogger("silent");
  const runner = createJobRunner(databaseUrl, logger);
  onTestFinished(() => runner.stop());
  let admissionCalls = 0;
  const dependencies = {
    packages: modulePackageCatalog,
    admission: {
      requireAdmitted: () => {
        admissionCalls++;
        return Promise.reject(
          new ApplicationError("UNAVAILABLE", "Sandboxes can't run uploaded modules yet."),
        );
      },
    },
    orm,
    transact,
    jobs: runner.queue,
    databases: testSandboxDatabases(databaseUrl),
    secretBox: TEST_SECRET_BOX,
    logger,
    release: "1.0",
    exportLiveSettings: createLiveSettingsExporter(orm),
    prepareLauncher: createProcessPrepareLauncher({
      command: [process.execPath, "-e", "process.exit(0)"],
    }),
  };
  const service = createSandboxService(dependencies);
  await runner.start([sandboxJobs({ sandboxes: service, logger })], { work: false });
  const control = createSlotControlService(dependencies);
  return {
    owner,
    get admissionCalls() {
      return admissionCalls;
    },
    agent,
    events,
    service,
    dependencies,
    control,
    start: () => service.start(agent, demoSandbox),
    prepare: (id: string) => service.prepareRun(SYSTEM, id),
    end: (id: string) => service.end(owner, { runId: id, reason: "STOPPED_BY_PERSON" }),
  };
}

export type SandboxLive = Awaited<ReturnType<typeof sandboxLive>>;

export async function nextSandboxRun(orm: Orm, runId: string) {
  const [previous] = await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, runId));
  const id = randomUUID();
  await orm.insert(sandboxRuns).values({
    ...previous!,
    id,
    state: "PREPARING",
    endedAt: null,
    endReason: null,
    startedAt: new Date(),
    credentialHash: null,
  });
  return id;
}

export async function storedCandidate(
  live: SandboxLive,
  candidate: { moduleId: string; version: string; digest: string; bytes: Buffer;
    manifest?: typeof modulePackages.$inferInsert.manifest;
  } = migrationPackage("acme.example"),
  viaAgentConnection = live.agent.agentConnection!.id,
) {
  const { orm } = live.dependencies;
  const { version, bytes: content, digest, moduleId } = candidate;
  const fileId = await fileStorage.storeFile(orm, {
    content,
    mimeType: "application/gzip",
  });
  const id = randomUUID();
  await orm.insert(modulePackages).values({
    id,
    fileId,
    digest,
    module: moduleId,
    version,
    manifest: candidate.manifest ?? { sdk: "^0.1.0", webSdk: "^0.1.4", dependsOn: [] },
    submittedBy: live.owner.user!.userId,
    viaAgentConnection,
    submittedAt: new Date("2026-01-01T00:00:00Z"),
  });
  return { id, digest };
}

/** Stages a package run in the managed owner's database with the inert prepare launcher. */
export async function readyManagedPackageRun(env: TestEnv, releaseIdentity: string) {
  const db = connectDatabase(env.db.url, createLogger("silent"));
  onTestFinished(() => db.close());
  const owner = await owners.readOwner(db.orm);
  if (!owner) throw new Error("Sign in the managed owner before preparing the run");
  const ctx = PrincipalSecurityContext.setupOwner({ id: owner.userId, email: owner.email });
  const live = await sandboxLive(db.orm, env.db.url, ctx);
  const { claim, control, receipt } = await claimFreshPackageRun(live, releaseIdentity);
  expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(true);
  expect(
    await control.reportRunState(SYSTEM, claim.credential, { state: "READY", releaseIdentity }),
  ).toBe(true);
  return { sandboxId: claim.sandboxId, runId: claim.id, buildDigest: receipt.buildDigest };
}

/** Starts an agent sandbox with a stored candidate package on its own run host; the run is still preparing. */
export async function startPackageRun(
  live: SandboxLive,
  releaseIdentity: string,
  options: { candidate?: { id: string; digest: string }; clock?: () => Date } = {},
) {
  const candidate = options.candidate ?? (await storedCandidate(live));
  const deps = { ...live.dependencies, releaseIdentity };
  const liveUrl = "https://live.test";
  const runUrl = "https://*.pages.dev";
  const service = createSandboxService({
    ...deps,
    admission: configuredCandidateAdmission({
      mode: "self_hosted",
      publicUrl: liveUrl,
      agentSandboxRunUrl: runUrl,
    }),
  });
  const { runId } = await service.start(live.agent, { ...demoSandbox, packageIds: [candidate.id] });
  const control = createSlotControlService({
    ...deps,
    clock: options.clock,
    runHosts: { liveUrl, runUrl, sites: PUBLIC_SUFFIX_SITES, sharedSite: false },
  });
  return { service, control, runId, candidate };
}

export async function claimFreshPackageRun(
  live: SandboxLive,
  releaseIdentity: string,
  options: { candidate?: { id: string; digest: string }; clock?: () => Date } = {},
) {
  const deps = { ...live.dependencies, releaseIdentity };
  const { service, control, runId, candidate } = await startPackageRun(
    live,
    releaseIdentity,
    options,
  );
  await service.prepareRun(SYSTEM, runId);
  const [prepared] = await deps.orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, runId));
  const claim = await control.claim(SYSTEM, "AGENT", releaseIdentity);
  if (!claim?.migrationWitness) throw new Error("Missing first-claim migration witness");
  expect(claim.ownSite).toBe(true);
  const { preparationGeneration, launchGeneration } = claim.migrationWitness;
  expect(prepared?.migrationWitness).toMatchObject({ state: "PREPARED", preparationGeneration });
  expect(preparationGeneration).toEqual(expect.stringMatching(/.+/));
  expect(launchGeneration).toEqual(expect.stringMatching(/.+/));
  expect(claim.migrationWitness).toEqual({ preparationGeneration, launchGeneration });
  const digest = buildDigest({
    release: deps.release,
    releaseIdentity,
    packages: [candidate.digest],
  });
  return {
    service,
    control,
    claim,
    receipt: {
      runId,
      preparationGeneration,
      launchGeneration,
      buildDigest: digest,
      releaseIdentity,
    },
  };
}
