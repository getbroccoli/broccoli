import { expect, inject, it, onTestFinished } from "vitest";
import { employeeServices } from "@broccoli/api/testing";

import {
  ADMIN,
  createBrowser,
  createEmptyTestDatabase,
  EXAMPLE_FIELDS,
  exampleFieldsModule,
  loadedExampleFields,
  startTestBroccoliServer,
  test,
  TEST_OWNER,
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

test("keeps health available and withholds employee fields and history after a load refusal", async ({
  databaseUrl,
  orm,
  seed,
}) => {
  await seed.owner();
  const credentials = { email: "admin@example.com", password: TEST_OWNER.password };
  const admin = await seed.user({ ...credentials, permissionProfiles: ["ADMIN"] });
  const { id } = await seed.employee({ userId: admin.id });
  const customFields = await loadedExampleFields(orm);
  await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "example.territory", valueJson: "north" }],
  });
  const module = exampleFieldsModule(
    EXAMPLE_FIELDS.filter((field) => field.id !== "example.quota"),
  );
  const server = await startTestBroccoliServer(databaseUrl, { modules: [module] });
  onTestFinished(() => server.stop());
  const browser = createBrowser(server.url);

  expect(await waitForStartup(server)).toEqual({ httpStatus: 503, status: "unavailable" });
  expect((await browser.get("/healthz")).status).toBe(200);
  expect((await browser.post("/api/auth/sign-in/email", credentials)).status).toBe(200);
  const fields = await browser.graphql(
    `query Fields($id: ID!) { employee(id: $id) { fields { valueJson } } }`,
    { id },
  );
  expect(await fields.json()).toEqual({ data: { employee: { fields: [] } } });
  const history = await browser.graphql(
    `query History($id: ID!) {
    recordHistory(recordType: EMPLOYEE, recordId: $id) { edges { node { changes { field newValue } } } }
  }`,
    { id },
  );
  expect(await history.json()).toMatchObject({ errors: [{ extensions: { code: "CONFLICT" } }] });
});

async function emptyDatabase() {
  const db = await createEmptyTestDatabase(run);
  onTestFinished(() => db.drop());
  return db;
}
