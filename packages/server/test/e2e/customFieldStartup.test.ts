import { expect, inject, it, onTestFinished } from "vitest";
import pg from "pg";
import { sql } from "drizzle-orm";
import { eventProcess, seedProcess } from "@getbroccoli/api/testing";
import { defineModule, SDK_VERSION } from "@getbroccoli/sdk/module";
import type { ModulePermissions } from "@getbroccoli/sdk/security";

import {
  connectDatabase,
  createBrowser,
  createLogger,
  createEmptyTestDatabase,
  EXAMPLE_FIELDS,
  EXAMPLE_GRANTS,
  exampleFieldsModule,
  renewalTrigger,
  startTestBroccoliServer,
  waitForStartup,
} from "#test/support";

const run = inject("testRun");

it("becomes ready on a fresh database with employee fields declared", async () => {
  const { url } = await emptyDatabase();
  const server = await startTestBroccoliServer(url, { modules: [exampleFieldsModule()] });
  onTestFinished(() => server.stop());

  expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });
});

it("refuses startup when a module declares a field outside its namespace", async () => {
  const { url } = await emptyDatabase();
  const module = exampleFieldsModule([{ ...EXAMPLE_FIELDS[0]!, id: "other.territory" }]);

  const startup = startTestBroccoliServer(url, { modules: [module] });
  void startup.then(
    (server) => onTestFinished(() => server.stop()),
    () => undefined,
  );

  await expect(startup).rejects.toEqual(
    new Error(
      "Module example: custom field other.territory must be named example.<name>, the name a lowercase letter then letters or digits.",
    ),
  );
});

it("keeps health available and rejects GraphQL, MCP and agent file links after a module drops a stored field", async () => {
  const { url } = await emptyDatabase();
  const first = await startTestBroccoliServer(url, { modules: [exampleFieldsModule()] });
  try {
    expect(await waitForStartup(first)).toEqual({ httpStatus: 200, status: "ready" });
  } finally {
    await first.stop();
  }
  const module = exampleFieldsModule(
    EXAMPLE_FIELDS.filter((field) => field.id !== "example.quota"),
  );

  const restarted = await startTestBroccoliServer(url, { modules: [module] });
  onTestFinished(() => restarted.stop());

  expect(await waitForStartup(restarted)).toEqual({ httpStatus: 503, status: "unavailable" });
  const browser = createBrowser(restarted.url);
  expect((await browser.get("/healthz")).status).toBe(200);
  const graphql = await browser.graphql("{ me { email } }");
  const mcp = await browser.post("/api/mcp", { jsonrpc: "2.0", id: 1, method: "ping" });
  const fileLink = await browser.post("/api/agent-files", {});
  for (const response of [graphql, mcp, fileLink]) {
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      errors: [{ message: "The server is not ready.", extensions: { code: "UNAVAILABLE" } }],
    });
  }
});

it("stays unavailable after restart when a published process uses a field marked inactive", async () => {
  const { url } = await emptyDatabase();
  const first = await startTestBroccoliServer(url, { modules: [exampleFieldsModule()] });
  const database = connectDatabase(url, createLogger("silent"));
  onTestFinished(() => database.close());
  try {
    expect(await waitForStartup(first)).toEqual({ httpStatus: 200, status: "ready" });
    await seedProcess(database.orm, {
      key: "renewal",
      definition: { ...eventProcess("employees.added"), trigger: renewalTrigger },
    });
  } finally {
    await first.stop();
  }
  const readDefinition = async () =>
    (
      await database.orm.execute(
        sql`select definition from custom_field_definitions where field_id = ${renewalTrigger.dateField}`,
      )
    ).rows;
  const before = await readDefinition();
  expect(before).toMatchObject([{ definition: { active: true } }]);
  const fields = EXAMPLE_FIELDS.map((field) =>
    field.id === renewalTrigger.dateField ? { ...field, active: false } : field,
  );

  const restarted = await startTestBroccoliServer(url, { modules: [exampleFieldsModule(fields)] });
  onTestFinished(() => restarted.stop());

  expect(await waitForStartup(restarted)).toEqual({ httpStatus: 503, status: "unavailable" });
  expect(await readDefinition()).toEqual(before);
});

it("stops while another connection holds the custom field definitions lock", async () => {
  const { url } = await emptyDatabase();
  const modules = [exampleFieldsModule()];
  const first = await startTestBroccoliServer(url, { modules });
  try {
    expect(await waitForStartup(first)).toEqual({ httpStatus: 200, status: "ready" });
  } finally {
    await first.stop();
  }
  const blocker = new pg.Client({ connectionString: url });
  await blocker.connect();
  onTestFinished(() => blocker.end());
  await blocker.query("begin");
  await blocker.query("lock table custom_field_definitions in exclusive mode");

  const restarted = await startTestBroccoliServer(url, { modules });
  onTestFinished(async () => {
    await blocker.query("rollback");
    await restarted.stop();
  });
  await expect
    .poll(async () => {
      const { rows } = await blocker.query<{ waiting: boolean }>(`select exists (
      select from pg_locks where relation = 'custom_field_definitions'::regclass
        and database = (select oid from pg_database where datname = current_database())
        and not granted
    ) as waiting`);
      return rows[0]!.waiting;
    })
    .toBe(true);

  await expect(restarted.stop()).resolves.toBeUndefined();
}, 15_000);

it("refuses startup when a module grants access to another module's field", async () => {
  const { url } = await emptyDatabase();
  const other = defineModule({
    id: "other",
    version: "1.0.0",
    sdkRange: SDK_VERSION,
    dependsOn: [],
    create: () => ({
      name: "other",
      fields: [{ ...EXAMPLE_FIELDS[1]!, id: "other.quota", sensitive: true }],
    }),
  });
  const module = exampleFieldsModule(EXAMPLE_FIELDS, [
    { ...EXAMPLE_GRANTS[0]!, key: "example.x", sensitiveFields: ["other.quota"] },
  ]);

  const startup = startTestBroccoliServer(url, { modules: [{ definition: other }, module] });
  void startup.then(
    (server) => onTestFinished(() => server.stop()),
    () => undefined,
  );

  await expect(startup).rejects.toEqual(
    new Error(
      "Module example: grant example.x names field other.quota, which is not one of its own sensitive fields on employee.",
    ),
  );
});

it("refuses startup when a module profile grants access to core employee records", async () => {
  const { url } = await emptyDatabase();
  const fleet = defineModule({
    id: "acme.fleet",
    version: "1.0.0",
    sdkRange: SDK_VERSION,
    dependsOn: [],
    create: () => ({
      name: "acme.fleet",
      permissions: {
        profiles: [
          {
            key: "acme.fleet.DISPATCHER",
            label: "Dispatcher",
            description: "Plans jobs.",
            grants: [
              {
                key: "acme.fleet.employee.read",
                object: "employee",
                actions: ["read"],
                scope: "all",
              },
            ],
          },
        ],
      } satisfies ModulePermissions,
    }),
  });

  const startup = startTestBroccoliServer(url, { modules: [{ definition: fleet }] });
  void startup.then(
    (server) => onTestFinished(() => server.stop()),
    () => undefined,
  );

  await expect(startup).rejects.toEqual(
    new Error(
      "Module acme.fleet: profile acme.fleet.DISPATCHER grant acme.fleet.employee.read names object employee, which is not one of the module's own objects.",
    ),
  );
});

it("refuses startup for a module with the id custom, which Settings fields own", async () => {
  const { url } = await emptyDatabase();
  const custom = defineModule({
    id: "custom",
    version: "1.0.0",
    sdkRange: SDK_VERSION,
    dependsOn: [],
    create: () => ({ name: "custom" }),
  });

  const startup = startTestBroccoliServer(url, { modules: [{ definition: custom }] });
  void startup.then(
    (server) => onTestFinished(() => server.stop()),
    () => undefined,
  );

  await expect(startup).rejects.toEqual(
    new Error(
      "Module custom has the id of another module or of a handle Broccoli passes to modules.",
    ),
  );
});

async function emptyDatabase() {
  const db = await createEmptyTestDatabase(run);
  onTestFinished(() => db.drop());
  return db;
}
