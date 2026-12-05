import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { tmpdir } from "node:os";
import { PgBoss } from "pg-boss";
import { inject, onTestFinished } from "vitest";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";
import type { Orm } from "@broccoli/sdk/db";

import { createJobRunner } from "../../src/core/jobs";
import { createLogger } from "../../src/core/logger";
import {
  sandboxRuns,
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
import { seedAgentConnection } from "./seedAgentConnection";
import { emptyEmployeeDirectory, SYSTEM } from "./testSecurityContext";
import { TEST_SECRET_BOX } from "./testSecretBox";
import { TestSeed } from "./testSeed";

export const demoSandbox = {
  name: "Demo company",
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
    await use(await sandboxLive(orm, databaseUrl));
  },
});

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

async function sandboxLive(orm: Orm, databaseUrl: string) {
  const { transact, events } = domainEvents(orm);
  const owner = await new TestSeed(orm).owner();
  const { connectionId } = await seedAgentConnection(orm, { userId: owner.user!.userId });
  const agent = PrincipalSecurityContext.user(owner.user!, emptyEmployeeDirectory, {
    agentConnection: { id: connectionId, scopes: new Set(["broccoli:read", "broccoli:write"]) },
  });
  const logger = createLogger("silent");
  const databases = testSandboxDatabases(databaseUrl);
  const jobs = await sandboxJobQueue(databaseUrl);
  const dependencies = {
    orm,
    transact,
    jobs,
    databases,
    secretBox: TEST_SECRET_BOX,
    logger,
    release: "1.0",
    prepareLauncher: createProcessPrepareLauncher({
      command: [process.execPath, "-e", "process.exit(0)"],
    }),
  };
  const service = createSandboxService(dependencies);
  const control = createSlotControlService({ ...dependencies, sandboxes: service });
  return {
    owner,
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

async function sandboxJobQueue(databaseUrl: string) {
  // Declare the real queues without workers so the test controls exactly when jobs run.
  const setup = new PgBoss(databaseUrl);
  await setup.start();
  try {
    await setup.createQueue("sandboxes.prepareRun");
    await setup.createQueue("sandboxes.endLogin");
    await setup.createQueue("sandboxes.checkSizes");
  } finally {
    await setup.stop();
  }
  const runner = createJobRunner(databaseUrl, createLogger("silent"));
  onTestFinished(() => runner.stop());
  await runner.start([]);
  return runner.queue;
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
