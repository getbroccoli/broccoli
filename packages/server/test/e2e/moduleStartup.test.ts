import { sql } from "drizzle-orm";
import { expect, inject, it, onTestFinished } from "vitest";
import type { OptionalModule } from "@getbroccoli/api";
import { timeOffModule } from "@getbroccoli/module-time-off";
import { defineModule, SDK_VERSION, type ModuleCreateDependencies } from "@getbroccoli/sdk/module";

import {
  connectDatabase,
  createLogger,
  createEmptyTestDatabase,
  startTestBroccoliServer,
  waitForStartup,
} from "#test/support";

const run = inject("testRun");

it("starts a dependant listed before its provider and passes it the provider's exports", async () => {
  const { url } = await emptyDatabase();
  const { employeeSummary, employeeLookup, descriptions } = employeeModules();

  const server = await startWith(url, [
    { definition: employeeSummary },
    { definition: employeeLookup },
  ]);

  expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });
  expect(descriptions).toEqual(["employee 42"]);
});

it("refuses to start a module whose dependency the build does not run", async () => {
  const { url } = await emptyDatabase();
  const { employeeSummary, created } = employeeModules();

  const startup = startWith(url, [{ definition: employeeSummary }]);

  await expect(startup).rejects.toEqual(
    new Error("Module employeeSummary depends on employeeLookup, which this build does not run."),
  );
  expect(created).toEqual([]);
});

it("refuses a module that depends on an empty id", async () => {
  const { url } = await emptyDatabase();
  const { employeeLookup, created } = employeeModules();

  const startup = startWith(url, [{ definition: { ...employeeLookup, dependsOn: [""] } }]);

  await expect(startup).rejects.toEqual(
    new Error("Module employeeLookup depends on , which this build does not run."),
  );
  expect(created).toEqual([]);
});

it("refuses to start modules that depend on each other in a cycle", async () => {
  const { url } = await emptyDatabase();
  const { employeeLookup, employeeSummary, created } = employeeModules();

  const startup = startWith(url, [
    { definition: { ...employeeLookup, dependsOn: ["employeeSummary"] } },
    { definition: employeeSummary },
  ]);

  await expect(startup).rejects.toEqual(
    new Error(
      "Modules depend on each other in a cycle: employeeLookup → employeeSummary → employeeLookup.",
    ),
  );
  expect(created).toEqual([]);
});

it("refuses to start a module built for another SDK range", async () => {
  const { url } = await emptyDatabase();
  const { employeeLookup, employeeSummary, created } = employeeModules();

  const startup = startWith(url, [
    { definition: employeeLookup },
    { definition: { ...employeeSummary, sdkRange: "^0.0.1" } },
  ]);

  await expect(startup).rejects.toEqual(
    new Error(
      `Module employeeSummary was built for SDK ^0.0.1, but this build has SDK ${SDK_VERSION}.`,
    ),
  );
  expect(created).toEqual([]);
});

it("refuses to start a module whose id matches the built-in employees handle", async () => {
  const { url } = await emptyDatabase();
  const { employeeLookup, created } = employeeModules();

  const startup = startWith(url, [
    { definition: { ...employeeLookup, id: "employees", dependsOn: [] } },
  ]);

  await expect(startup).rejects.toEqual(
    new Error(
      "Module employees has the id of another module or of a handle Broccoli passes to modules.",
    ),
  );
  expect(created).toEqual([]);
});

it("refuses to start two modules with the same id", async () => {
  const { url } = await emptyDatabase();
  const { employeeLookup, employeeSummary, created } = employeeModules();

  const startup = startWith(url, [
    { definition: employeeLookup },
    { definition: { ...employeeSummary, id: "employeeLookup", dependsOn: [] } },
  ]);

  await expect(startup).rejects.toEqual(
    new Error(
      "Module employeeLookup has the id of another module or of a handle Broccoli passes to modules.",
    ),
  );
  expect(created).toEqual([]);
});

it("refuses the same module registered twice", async () => {
  const { url } = await emptyDatabase();
  const { employeeLookup, created } = employeeModules();
  const lookup = { definition: employeeLookup };

  const startup = startWith(url, [lookup, lookup]);

  await expect(startup).rejects.toEqual(
    new Error(
      "Module employeeLookup has the id of another module or of a handle Broccoli passes to modules.",
    ),
  );
  expect(created).toEqual([]);
});

it("refuses a module that records its migrations in core's journal table", async () => {
  const { url } = await emptyDatabase();
  const { employeeLookup } = employeeModules();
  const migrations = { folder: new URL(".", import.meta.url), table: "__drizzle_migrations" };

  const startup = startWith(url, [{ definition: employeeLookup, migrations }]);

  await expect(startup).rejects.toEqual(
    new Error(
      "Module employeeLookup records its migrations in __drizzle_migrations, which core already uses.",
    ),
  );
  expect(await journalTable(url, migrations.table)).toBeNull();
});

it("reserves the sandbox migration journal even on live", async () => {
  const { url } = await emptyDatabase();
  const { employeeLookup } = employeeModules();
  const migrations = { folder: new URL(".", import.meta.url), table: "__sandbox_migrations" };

  await expect(startWith(url, [{ definition: employeeLookup, migrations }])).rejects.toThrow(
    /__sandbox_migrations/,
  );
});

it("keeps the sandbox mail store and its journal out of live's database", async () => {
  const { url } = await emptyDatabase();
  const server = await startWith(url, []);
  expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });
  const db = connectDatabase(url, createLogger("silent"));
  try {
    expect(
      (
        await db.orm.execute(sql`select to_regclass('public.sandbox_captured_mail') as mail,
      to_regclass('drizzle.__sandbox_migrations') as journal`)
      ).rows,
    ).toEqual([{ mail: null, journal: null }]);
  } finally {
    await db.close();
  }
});

it("refuses two modules that share one journal table", async () => {
  const { url } = await emptyDatabase();
  const { employeeLookup, employeeSummary } = employeeModules();
  const migrations = { folder: new URL(".", import.meta.url), table: "__shared_migrations" };

  const startup = startWith(url, [
    { definition: employeeLookup, migrations },
    { definition: { ...employeeSummary, dependsOn: [] }, migrations },
  ]);

  await expect(startup).rejects.toEqual(
    new Error(
      "Module employeeSummary records its migrations in __shared_migrations, which module employeeLookup already uses.",
    ),
  );
  expect(await journalTable(url, migrations.table)).toBeNull();
});

it("refuses two modules whose journal tables Postgres names alike", async () => {
  const { url } = await emptyDatabase();
  const { employeeLookup, employeeSummary } = employeeModules();
  const folder = new URL(".", import.meta.url);
  const prefix = "j".repeat(62);
  const first = prefix + "é";
  const second = prefix + "ā";

  const startup = startWith(url, [
    { definition: employeeLookup, migrations: { folder, table: first } },
    { definition: { ...employeeSummary, dependsOn: [] }, migrations: { folder, table: second } },
  ]);

  await expect(startup).rejects.toEqual(
    new Error(
      `Module employeeSummary records its migrations in ${second}, which module employeeLookup already uses.`,
    ),
  );
  expect(await journalTable(url, first)).toBeNull();
});

it("refuses a malformed record port and a misnamed email template in one start", async () => {
  const { url } = await emptyDatabase();
  const port = {
    list: () => Promise.resolve([]),
    read: () => Promise.resolve(null),
    title: "name",
  };
  const fleet = defineModule({
    id: "fleet",
    version: "0.1.0",
    sdkRange: timeOffModule.sdkRange,
    dependsOn: [],
    create: () =>
      ({
        name: "fleet",
        recordTypes: { "fleet.Job": { port } },
        emailTemplates: { "tasks.task_assigned": { recordType: "fleet.Job" } },
      }) as never,
  });

  const startup = startWith(url, [{ definition: fleet }]);

  await expect(startup).rejects.toEqual(
    new Error(
      "Module fleet: record type fleet.Job port must describe its fields.\n" +
        "Module fleet: notification email template tasks.task_assigned must be named fleet.<name>, starting with its module id.",
    ),
  );
});

it("refuses a process whose notify step has no email template, without reading that step", async () => {
  const { url } = await emptyDatabase();
  const send = { key: "send", kind: "action", action: { name: "notifications.notify" } };
  const fleet = defineModule({
    id: "fleet",
    version: "0.1.0",
    sdkRange: timeOffModule.sdkRange,
    dependsOn: [],
    create: () =>
      ({
        name: "fleet",
        processes: [
          { key: "dispatch", trigger: { kind: "manual", visibility: ["in_app"] }, steps: [send] },
        ],
      }) as never,
  });

  const startup = startWith(url, [{ definition: fleet }]);

  await expect(startup).rejects.toEqual(
    new Error(
      "Module fleet: process dispatch step send is an action step, but a process opens on a page step.",
    ),
  );
});

async function journalTable(url: string, table: string) {
  const database = connectDatabase(url, createLogger("silent"));
  try {
    const { rows } = await database.orm.execute(
      sql`select to_regclass(${"drizzle." + table}) as journal`,
    );
    return rows[0]!.journal;
  } finally {
    await database.close();
  }
}

function startWith(url: string, modules: readonly OptionalModule[]) {
  const startup = startTestBroccoliServer(url, { modules });
  void startup.then(
    (server) => onTestFinished(() => server.stop()),
    () => undefined,
  );
  return startup;
}

async function emptyDatabase() {
  const database = await createEmptyTestDatabase(run);
  onTestFinished(() => database.drop());
  return database;
}

interface EmployeeLookup {
  describe(id: string): string;
}

function employeeModules() {
  const created: string[] = [];
  const descriptions: string[] = [];
  const employeeLookup = defineModule({
    id: "employeeLookup",
    version: "0.1.0",
    sdkRange: timeOffModule.sdkRange,
    dependsOn: ["employees"],
    create() {
      created.push("employeeLookup");
      const lookup: EmployeeLookup = { describe: (id) => `employee ${id}` };
      return { name: "employeeLookup", exports: lookup };
    },
  });
  const employeeSummary = defineModule({
    id: "employeeSummary",
    version: "0.1.0",
    sdkRange: timeOffModule.sdkRange,
    dependsOn: ["employeeLookup"],
    create(deps: ModuleCreateDependencies & { employeeLookup: EmployeeLookup }) {
      created.push("employeeSummary");
      descriptions.push(deps.employeeLookup.describe("42"));
      return { name: "employeeSummary" };
    },
  });
  return { employeeLookup, employeeSummary, created, descriptions };
}
