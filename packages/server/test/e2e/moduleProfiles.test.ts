import { onTestFinished } from "vitest";
import { seedJob } from "@broccoli/module-fleet/testing";

import {
  connectDatabase,
  copyInvite,
  createLogger,
  expect,
  fleetTest,
  optionalModules,
  signInEmployee,
  test,
  TEST_OWNER,
  TestEnv,
} from "#test/support";

fleetTest("a signed-in employee sees the profiles the loaded modules declare", async ({ env }) => {
  await env.seed.owner();
  const ana = await signInEmployee(env, "Ana");

  const response = await ana.browser.graphql("{ moduleProfiles { id label description } }");

  expect(await response.json()).toEqual({
    data: {
      moduleProfiles: [
        {
          id: "acme.fleet.DISPATCHER",
          label: "Dispatcher",
          description: "Plans every truck's jobs.",
        },
      ],
    },
  });
});

fleetTest(
  "giving a driver the Dispatcher profile lets them see every driver's jobs",
  async ({ env }) => {
    const { browser: owner } = await env.signInAsOwner();
    const ana = await signInEmployee(env, "Ana");
    const other = await env.seed.employee();
    const db = connectDatabase(env.db.url, createLogger("silent"));
    onTestFinished(() => db.close());
    const date = "2026-12-04";
    const ownJob = await seedJob(db.orm, { reference: "J-1", date, driverId: ana.id });
    const otherJob = await seedJob(db.orm, { reference: "J-2", date, driverId: other.id });

    const assigned = await owner.graphql(
      `mutation($input: EmployeeSetPermissionProfilesInput!) {
    employees { setPermissionProfiles(input: $input) { employee { permissionProfiles } error { __typename } } }
  }`,
      { input: { id: ana.id, profiles: ["acme.fleet.DISPATCHER"] } },
    );
    expect(await assigned.json()).toEqual({
      data: {
        employees: {
          setPermissionProfiles: {
            employee: { permissionProfiles: ["EMPLOYEE", "acme.fleet.DISPATCHER"] },
            error: null,
          },
        },
      },
    });

    const response = await ana.browser.graphql(`{
    me { permissionProfiles }
    records(recordType: "acme.fleet.Job") { edges { node { id } } }
  }`);
    expect(await response.json()).toEqual({
      data: {
        me: { permissionProfiles: ["EMPLOYEE", "acme.fleet.DISPATCHER"] },
        records: { edges: [{ node: { id: ownJob } }, { node: { id: otherJob } }] },
      },
    });
  },
);

fleetTest(
  "accepting a Dispatcher invite gives the signed-in user that profile",
  async ({ env }) => {
    const { browser: owner } = await env.signInAsOwner();
    await env.seed.setupStep("done");
    const employee = await env.seed.employee();
    const token = await copyInvite(owner, employee.id, ["acme.fleet.DISPATCHER"]);
    const browser = env.browser();

    const accepted = await browser.post("/api/auth/invite/accept", {
      token,
      password: TEST_OWNER.password,
    });

    expect(accepted.status).toBe(200);
    expect(await (await browser.graphql("{ me { permissionProfiles } }")).json()).toEqual({
      data: { me: { permissionProfiles: ["EMPLOYEE", "acme.fleet.DISPATCHER"] } },
    });
  },
);

test("without Fleet a signed-in Dispatcher sees only EMPLOYEE and no module profiles", async () => {
  const env = await TestEnv.start({ modules: optionalModules({ timeOff: true }) });
  onTestFinished(() => env.stop());
  await env.seed.owner();
  const ana = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);

  const response = await ana.browser.graphql("{ me { permissionProfiles } moduleProfiles { id } }");

  expect(await response.json()).toEqual({
    data: { me: { permissionProfiles: ["EMPLOYEE"] }, moduleProfiles: [] },
  });
});
