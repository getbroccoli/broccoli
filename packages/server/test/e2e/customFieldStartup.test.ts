import { expect, inject, it, onTestFinished } from "vitest";

import {
  createEmptyTestDatabase,
  EXAMPLE_FIELDS,
  exampleFieldsModule,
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

it("stays unavailable when a module drops a previously stored field", async () => {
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
});

async function emptyDatabase() {
  const db = await createEmptyTestDatabase(run);
  onTestFinished(() => db.drop());
  return db;
}
