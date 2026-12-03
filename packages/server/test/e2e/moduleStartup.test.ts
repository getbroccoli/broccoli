import { expect, inject, it, onTestFinished } from "vitest";
import type { OptionalModuleDependencies } from "@broccoli/api";
import { timeOffModule } from "@broccoli/module-time-off";
import { defineModule, SDK_VERSION } from "@broccoli/sdk/module";

import { createEmptyTestDatabase, startTestBroccoliServer, waitForStartup } from "#test/support";

const run = inject("testRun");

it("starts a dependant listed before its provider and passes it the provider's exports", async () => {
  const { url } = await emptyDatabase();
  const { employeeSummary, employeeLookup, descriptions } = employeeModules();

  const server = await startTestBroccoliServer(url, {
    modules: [{ definition: employeeSummary }, { definition: employeeLookup }],
  });
  onTestFinished(() => server.stop());

  expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });
  expect(descriptions).toEqual(["employee 42"]);
});

it("refuses to start a module whose dependency the build does not run", async () => {
  const { url } = await emptyDatabase();
  const { employeeSummary, created } = employeeModules();

  const startup = startTestBroccoliServer(url, { modules: [{ definition: employeeSummary }] });

  await expect(startup).rejects.toEqual(
    new Error("Module employeeSummary depends on employeeLookup, which this build does not run."),
  );
  expect(created).toEqual([]);
});

it("refuses a module that depends on an empty id", async () => {
  const { url } = await emptyDatabase();
  const { employeeLookup, created } = employeeModules();

  const startup = startTestBroccoliServer(url, {
    modules: [{ definition: { ...employeeLookup, dependsOn: [""] } }],
  });

  await expect(startup.then((server) => server.stop())).rejects.toEqual(
    new Error("Module employeeLookup depends on , which this build does not run."),
  );
  expect(created).toEqual([]);
});

it("refuses to start modules that depend on each other in a cycle", async () => {
  const { url } = await emptyDatabase();
  const { employeeLookup, employeeSummary, created } = employeeModules();

  const startup = startTestBroccoliServer(url, {
    modules: [
      { definition: { ...employeeLookup, dependsOn: ["employeeSummary"] } },
      { definition: employeeSummary },
    ],
  });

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

  const startup = startTestBroccoliServer(url, {
    modules: [
      { definition: employeeLookup },
      { definition: { ...employeeSummary, sdkRange: "^0.0.1" } },
    ],
  });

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

  const startup = startTestBroccoliServer(url, {
    modules: [{ definition: { ...employeeLookup, id: "employees", dependsOn: [] } }],
  });

  await expect(startup.then((server) => server.stop())).rejects.toEqual(
    new Error(
      "Module employees has the id of another module or of a handle Broccoli passes to modules.",
    ),
  );
  expect(created).toEqual([]);
});

it("refuses to start two modules with the same id", async () => {
  const { url } = await emptyDatabase();
  const { employeeLookup, employeeSummary, created } = employeeModules();

  const startup = startTestBroccoliServer(url, {
    modules: [
      { definition: employeeLookup },
      { definition: { ...employeeSummary, id: "employeeLookup", dependsOn: [] } },
    ],
  });

  await expect(startup.then((server) => server.stop())).rejects.toEqual(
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

  const startup = startTestBroccoliServer(url, { modules: [lookup, lookup] });

  await expect(startup.then((server) => server.stop())).rejects.toEqual(
    new Error(
      "Module employeeLookup has the id of another module or of a handle Broccoli passes to modules.",
    ),
  );
  expect(created).toEqual([]);
});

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
    create(deps: OptionalModuleDependencies & { employeeLookup: EmployeeLookup }) {
      created.push("employeeSummary");
      descriptions.push(deps.employeeLookup.describe("42"));
      return { name: "employeeSummary" };
    },
  });
  return { employeeLookup, employeeSummary, created, descriptions };
}
