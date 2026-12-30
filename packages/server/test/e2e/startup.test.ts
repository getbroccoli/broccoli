import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { connect, createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { sql } from "drizzle-orm";
import pg from "pg";
import { expect, inject, it, onTestFinished, vi } from "vitest";
import { createModules, MigrationFailed } from "@getbroccoli/api";
import {
  agentConnectionService,
  agentTokenService,
  startSimpleHttpServer,
} from "@getbroccoli/api/testing";
import { exampleMigrations, exampleModule } from "@getbroccoli/module-example";
import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import {
  createBrowser,
  createEmptyTestDatabase,
  createLogger,
  employeeDirectory,
  fetchReadiness,
  freePort,
  holdMigrationLock,
  optionalModules,
  type RunningServer,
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

it("retries when the connection drops while waiting for the migration lock", async () => {
  const database = await emptyDatabase();
  let proxy = await startDisconnectingProxy(database.url);
  onTestFinished(() => proxy.disconnect());
  const port = Number(new URL(proxy.url).port);
  const lock = await holdMigrationLock(database.url);
  const startup = startTestBroccoliServer(proxy.url);
  stopAfterTest(startup);
  try {
    await expect.poll(() => lock.hasWaitingSession()).toBe(true);
    await proxy.disconnect();
    const stateAfterDisconnect = await Promise.race([startup, Promise.resolve("pending")]);
    proxy = await startDisconnectingProxy(database.url, port);
    expect(stateAfterDisconnect).toBe("pending");
  } finally {
    await lock.release();
  }

  const server = await startup;
  await expect.poll(() => fetchReadiness(server), { timeout: 10_000 }).toEqual(READY);
});

test("waits for the migration lock before listening and serving the owner", async ({
  databaseUrl,
  seed,
}) => {
  await seed.owner(TEST_OWNER);
  const port = await freePort();
  const lock = await holdMigrationLock(databaseUrl);
  const startup = startTestBroccoliServer(databaseUrl, { port });
  stopAfterTest(startup);
  try {
    await expect.poll(() => lock.hasWaitingSession()).toBe(true);
    await expect.soft(Promise.race([startup, Promise.resolve("pending")])).resolves.toBe("pending");
    await expect.soft(connectToPort(port)).rejects.toMatchObject({ code: "ECONNREFUSED" });
  } finally {
    await lock.release();
  }

  const server = await startup;
  expect(await waitForStartup(server)).toEqual(READY);
  const browser = createBrowser(server.url);
  expect((await browser.post("/api/auth/sign-in/email", TEST_OWNER)).status).toBe(200);
  const response = await browser.graphql("{ me { email } }");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ data: { me: { email: TEST_OWNER.email } } });
});

test("opens HTTP only after supervised jobs gain admission", async ({ databaseUrl, orm }) => {
  const port = await freePort();
  const holder = new pg.Client({ connectionString: databaseUrl });
  await holder.connect();
  using connections = vi.spyOn(pg.Client.prototype, "connect");
  let startup: Promise<RunningServer>;
  try {
    const {
      rows: [holderSession],
    } = await holder.query<{ pid: number }>(
      "select pg_backend_pid() as pid, pg_advisory_lock(0x42524F, 0x52454C)",
    );
    startup = startTestBroccoliServer(databaseUrl, { port, supervisedJobs: {} });
    stopAfterTest(startup);
    await expect
      .poll(
        async () => {
          const result = await orm.execute<{ waiting: boolean }>(sql`
        select exists (select from pg_locks
          where database=(select oid from pg_database where datname=current_database())
            and locktype='advisory' and classid=0x42524F and objid=0x4C4956
            and objsubid=2 and granted and ${holderSession!.pid} = any(pg_blocking_pids(pid))) as waiting`);
          return result.rows[0]!.waiting;
        },
        { timeout: 10_000 },
      )
      .toBe(true);
    await expect(connectToPort(port)).rejects.toMatchObject({ code: "ECONNREFUSED" });
  } finally {
    await holder.end();
  }
  const server = await startup;
  const { rows } = await orm.execute<{ pid: number }>(sql`
    select pid from pg_locks where database=(select oid from pg_database where datname=current_database())
      and locktype='advisory' and classid=0x42524F and objid=0x4C4956 and objsubid=2 and granted`);
  expect(rows).toHaveLength(1);
  const owner = connections.mock.contexts.find(
    (client) =>
      client instanceof pg.Client && "processID" in client && client.processID === rows[0]!.pid,
  );
  if (!(owner instanceof pg.Client)) throw new Error("Missing lock holder's client");
  owner.connection.stream.pause();
  try {
    expect(
      await Promise.all([fetchReadiness(server, 2_000), fetchReadiness(server, 2_000)]),
    ).toEqual([READY, READY]);
  } finally {
    owner.connection.stream.resume();
  }
});

test("is ready with both exchange rate jobs scheduled while the ECB is unreachable", async ({
  databaseUrl,
  orm,
}) => {
  const startup = startTestBroccoliServer(databaseUrl, { ecbHistoryUrl: "http://127.0.0.1:9" });
  stopAfterTest(startup);

  expect(await waitForStartup(await startup)).toEqual(READY);
  const { rows } = await orm.execute(
    sql`select name from pgboss.schedule where name like 'exchangeRates.%' order by name`,
  );
  expect(rows).toEqual([{ name: "exchangeRates.fetchDaily" }, { name: "exchangeRates.fillEmpty" }]);
});

test.for([
  ["an ordinary", {}],
  ["a supervised", { supervisedJobs: {} }],
] as const)("%s start is ready before the ECB answers", async ([, options], { databaseUrl }) => {
  const fetchEnded = Promise.withResolvers<string>();
  const ecb = await startSimpleHttpServer((_request, response) => {
    response.on("close", () => fetchEnded.resolve("the fetch gave up first"));
  });
  const startup = startTestBroccoliServer(databaseUrl, { ...options, ecbHistoryUrl: ecb.url });
  stopAfterTest(startup);
  // Runs before the server stops, so a fetch in progress cannot hold it up.
  onTestFinished(() => ecb.stop());

  // A start that waits for the fetch is ready only once the fetch has given up.
  const first = await Promise.race([startup.then(waitForStartup), fetchEnded.promise]);

  expect(first).toEqual(READY);
});

it("starts listening once the database comes up", async () => {
  const database = await emptyDatabase();
  const firstConnection = Promise.withResolvers<void>();
  const standIn = createServer((socket) => {
    socket.destroy();
    firstConnection.resolve();
  });
  await new Promise<void>((resolve) => standIn.listen(0, "127.0.0.1", resolve));
  const databasePort = (standIn.address() as AddressInfo).port;
  const databaseUrl = new URL(database.url);
  databaseUrl.host = `127.0.0.1:${databasePort}`;
  const port = await freePort();
  let disconnectProxy: (() => Promise<void>) | undefined;
  onTestFinished(() => disconnectProxy?.());
  const startup = startTestBroccoliServer(databaseUrl.href, { port });
  stopAfterTest(startup);
  try {
    await Promise.race([firstConnection.promise, startup]);
    await expect.soft(Promise.race([startup, Promise.resolve("pending")])).resolves.toBe("pending");
    await expect.soft(connectToPort(port)).rejects.toMatchObject({ code: "ECONNREFUSED" });
  } finally {
    await new Promise((resolve) => standIn.close(resolve));
    const proxy = await startDisconnectingProxy(database.url, databasePort);
    disconnectProxy = () => proxy.disconnect();
  }

  const server = await startup;
  await expect.poll(() => fetchReadiness(server), { timeout: 10_000 }).toEqual(READY);
});

it("rejects startup and releases the pool and lock when Example migrations fail", async () => {
  const database = await emptyDatabase();
  const client = new pg.Client({ connectionString: database.url });
  await client.connect();
  onTestFinished(() => client.end());
  await client.query("create table example_items (id uuid)");
  const port = await freePort();
  const dataDir = await mkdtemp(join(tmpdir(), "broccoli-data-"));
  onTestFinished(() => rm(dataDir, { recursive: true, force: true }));
  let orm!: Orm;
  const deployment = { mode: "self_hosted" } as const;
  const unusedUrl = "http://127.0.0.1:9";

  const startup = startServer(
    { databaseUrl: database.url, port, deployment, dataDir },
    createLogger("silent"),
    (dependencies) => {
      orm = dependencies.orm;
      return createModules(dependencies, {
        deployment,
        release: "1.0",
        modules: [
          ...optionalModules({ timeOff: true }),
          { definition: exampleModule, migrations: exampleMigrations },
        ],
        brandLookupUrl: null,
        broccoliAiUrl: unusedUrl,
        resendApiUrl: unusedUrl,
        googleRoutesUrl: unusedUrl,
        ecbHistoryUrl: null,
        openRouter: { url: unusedUrl, key: null },
        slack: { apiUrl: unusedUrl, relayUrl: unusedUrl },
      });
    },
  );
  stopAfterTest(startup);

  await expect(startup).rejects.toBeInstanceOf(MigrationFailed);
  await expect(startup).rejects.toMatchObject({
    journal: "__example_migrations",
    moduleId: exampleModule.id,
    reason: "JOURNAL_APPLY_FAILED",
    sqlState: "42P07",
    message: `Migrations of module ${exampleModule.id} failed`,
  });
  await expect(connectToPort(port)).rejects.toMatchObject({ code: "ECONNREFUSED" });
  await expect(orm.execute(sql`select 1`)).rejects.toMatchObject({
    cause: { message: "Cannot use a pool after calling end on the pool" },
  });
  const lock = await client.query(
    "select pg_try_advisory_lock(hashtext('broccoli.migrations')) as acquired",
  );
  expect(lock.rows).toEqual([{ acquired: true }]);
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
        agentAccess: {
          connections: agentConnectionService(orm),
          tokens: agentTokenService(orm),
        },
        employeeDirectory: employeeDirectory(orm),
        readInvitedProfiles: () => Promise.resolve(new Map()),
        profiles: PERMISSION_PROFILES,
        appMenuWarnings: [],
        packageWeb: [],
        recordTypes: {},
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
          clearWorkspace: () => Promise.resolve(),
        },
        passwordResetEmail: { queue: () => Promise.resolve() },
        loadDeclarations: () => Promise.resolve(),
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

async function connectToPort(port: number): Promise<void> {
  const socket = connect(port, "127.0.0.1");
  try {
    await once(socket, "connect");
  } finally {
    socket.destroy();
  }
}

function stopAfterTest(startup: Promise<RunningServer>): void {
  const started = startup.catch(() => undefined);
  onTestFinished(async () => {
    const server = await started;
    await server?.stop();
  });
}
