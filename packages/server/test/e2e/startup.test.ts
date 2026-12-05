import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { sql } from "drizzle-orm";
import { expect, inject, it, onTestFinished } from "vitest";
import type { Orm } from "@broccoli/sdk/db";
import { PERMISSION_PROFILES } from "@broccoli/sdk/security";

import {
  createBrowser,
  createEmptyTestDatabase,
  createLogger,
  employeeDirectory,
  fetchReadiness,
  holdMigrationLock,
  startDisconnectingProxy,
  startServer,
  startTestBroccoliServer,
  test,
  TEST_OWNER,
  type TestDatabase,
  waitForStartup,
} from "#test/support";

const run = inject("testRun");

const READY = { httpStatus: 200, status: "ready" };
const UNAVAILABLE = { httpStatus: 503, status: "unavailable" };

it("migrates one empty database from two instances starting together", async () => {
  const database = await emptyDatabase();
  const servers = await Promise.all([
    startTestBroccoliServer(database.url),
    startTestBroccoliServer(database.url),
  ]);
  onTestFinished(async () => {
    await Promise.all(servers.map((server) => server.stop()));
  });

  expect(await Promise.all(servers.map(waitForStartup))).toEqual([READY, READY]);
});

it("stays alive and unavailable when its connection drops during migration", async () => {
  const database = await emptyDatabase();
  const lock = await holdMigrationLock(database.url);
  onTestFinished(() => lock.release());
  const proxy = await startDisconnectingProxy(database.url);
  const server = await startTestBroccoliServer(proxy.url);
  onTestFinished(() => server.stop());
  await expect.poll(() => lock.hasWaitingSession()).toBe(true);

  await proxy.disconnect();

  expect(await waitForStartup(server)).toEqual(UNAVAILABLE);
  expect((await fetch(`${server.url}/healthz`)).status).toBe(200);
});

test("rejects GraphQL and MCP during migration and serves the owner once ready", async ({
  databaseUrl,
  seed,
}) => {
  await seed.owner(TEST_OWNER);
  const lock = await holdMigrationLock(databaseUrl);
  const query = "{ me { email } }";
  const server = await startTestBroccoliServer(databaseUrl).catch(async (error: unknown) => {
    await lock.release();
    throw error;
  });
  onTestFinished(() => server.stop());
  const browser = createBrowser(server.url);
  try {
    await expect.poll(() => lock.hasWaitingSession()).toBe(true);
    expect((await browser.get("/healthz")).status).toBe(200);
    expect((await browser.get("/readyz")).status).toBe(503);
    const graphql = await browser.graphql(query);
    const mcp = await browser.post("/api/mcp", { jsonrpc: "2.0", id: 1, method: "ping" });
    for (const response of [graphql, mcp]) {
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        errors: [{ message: "The server is not ready.", extensions: { code: "UNAVAILABLE" } }],
      });
    }
  } finally {
    await lock.release();
  }
  expect(await waitForStartup(server)).toEqual(READY);
  expect((await browser.post("/api/auth/sign-in/email", TEST_OWNER)).status).toBe(200);
  const response = await browser.graphql(query);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ data: { me: { email: TEST_OWNER.email } } });
});

it("stops while another instance holds the migration lock", async () => {
  const database = await emptyDatabase();
  const lock = await holdMigrationLock(database.url);
  onTestFinished(() => lock.release());
  const server = await startTestBroccoliServer(database.url);

  await expect(server.stop()).resolves.toBeUndefined();
}, 5_000);

it("becomes ready when the database comes up after it started", async () => {
  const database = await emptyDatabase();
  const port = await findFreePort();
  const databaseUrl = new URL(database.url);
  databaseUrl.host = `127.0.0.1:${port}`;
  const server = await startTestBroccoliServer(databaseUrl.href);
  onTestFinished(() => server.stop());
  expect(await waitForStartup(server)).toEqual(UNAVAILABLE);

  const proxy = await startDisconnectingProxy(database.url, port);
  onTestFinished(() => proxy.disconnect());

  await expect.poll(() => fetchReadiness(server), { timeout: 10_000 }).toEqual(READY);
});

it("rejects startup and closes the database pool when a module router throws", async () => {
  const database = await emptyDatabase();
  const dataDir = await mkdtemp(join(tmpdir(), "broccoli-data-"));
  onTestFinished(() => rm(dataDir, { recursive: true, force: true }));
  const routerError = new Error("Module router failed");
  let orm!: Orm;

  const startup = startServer(
    {
      databaseUrl: database.url,
      port: 0,
      deployment: { mode: "self_hosted" },
      dataDir,
    },
    createLogger("silent"),
    (dependencies) => {
      orm = dependencies.orm;
      return {
        employeeDirectory: employeeDirectory(orm),
        profiles: PERMISSION_PROFILES,
        manifests: [
          {
            name: "broken",
            typeDefs: "type Query { ping: String }",
            resolvers: {},
            router: () => {
              throw routerError;
            },
          },
        ],
        addApprovedPeople: () => Promise.resolve([]),
        setupDemo: {
          prepareStart: () => Promise.reject(new Error("No demo")),
          deleteAllEmployees: () => Promise.resolve(),
        },
        passwordResetEmail: { queue: () => Promise.resolve() },
        loadCustomFields: () => Promise.resolve(),
        migrations: [],
        publicProcesses: (_request, _response, next) => next(),
      };
    },
  );

  await expect(startup).rejects.toBe(routerError);
  await expect(orm.execute(sql`select 1`)).rejects.toMatchObject({
    cause: { message: "Cannot use a pool after calling end on the pool" },
  });
});

async function emptyDatabase(): Promise<TestDatabase> {
  const database = await createEmptyTestDatabase(run);
  onTestFinished(() => database.drop());
  return database;
}

async function findFreePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}
