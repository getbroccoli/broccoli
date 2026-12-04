import { sql } from "drizzle-orm";
import { onTestFinished } from "vitest";
import { recordsHandle } from "@broccoli/api/testing";
import { seedJob, seedTruck } from "@broccoli/module-fleet/testing";

import {
  connectDatabase,
  createLogger,
  expect,
  fleetJobs,
  fleetTest as test,
  signInEmployee,
  SYSTEM,
  test as baseTest,
  testTransactor,
} from "#test/support";

test("describes only the record types the caller may read", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");

  const response = await sam.browser.graphql(`{
    recordTypes {
      recordType module label labelPlural titleField
      fields { name label kind options { id label } to filterable sortable }
    }
  }`);

  expect(await response.json()).toEqual({
    data: {
      recordTypes: [
        {
          recordType: "acme.fleet.Job",
          module: "acme.fleet",
          label: "Job",
          labelPlural: "Jobs",
          titleField: "reference",
          fields: [
            { ...fieldDefaults, name: "reference", label: "Reference", kind: "TEXT" },
            {
              ...fieldDefaults,
              name: "truck",
              label: "Truck",
              kind: "LINK",
              to: "acme.fleet.Truck",
            },
            { ...fieldDefaults, name: "driver", label: "Driver", kind: "PERSON" },
            { ...fieldDefaults, name: "dispatcher", label: "Dispatcher", kind: "PERSON" },
            { ...fieldDefaults, name: "date", label: "Date", kind: "DATE", sortable: true },
            {
              ...fieldDefaults,
              name: "status",
              label: "Status",
              kind: "CHOICE",
              options: [
                { id: "planned", label: "Planned" },
                { id: "driving", label: "Driving" },
                { id: "done", label: "Done" },
              ],
            },
          ],
        },
      ],
    },
  });
});

test("lists the signed-in driver's jobs and jobs with no driver", async ({ env }) => {
  const { sam, own, unassigned } = await fleetJobs(env);

  const response = await sam.browser.graphql(listJobs);

  expect(await response.json()).toEqual({
    data: { records: { edges: [{ node: { id: unassigned } }, { node: { id: own } }] } },
  });
});

test("returns readable jobs in the order requested, skipping malformed and missing ids", async ({
  env,
}) => {
  const { sam, own, other, unassigned } = await fleetJobs(env);

  const response = await sam.browser.graphql(
    `query Jobs($ids: [ID!]!) {
    recordsByIds(recordType: "acme.fleet.Job", ids: $ids) { id }
  }`,
    { ids: [own, other, unassigned, missingId, "not-a-uuid"] },
  );

  expect(await response.json()).toEqual({
    data: { recordsByIds: [{ id: own }, { id: unassigned }] },
  });
});

test("refuses a driver who asks to list trucks", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");

  const response = await sam.browser.graphql(
    '{ records(recordType: "acme.fleet.Truck") { edges { node { id } } } }',
  );

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
});

test("refuses more than 1,000 record ids before removing repeats", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");
  const ids = Array<string>(1001).fill(missingId);

  const response = await sam.browser.graphql(
    `query($ids: [ID!]!) { recordsByIds(recordType: "acme.fleet.Job", ids: $ids) { id } }`,
    { ids },
  );

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [
      { extensions: { code: "INVALID_INPUT", fieldErrors: [{ field: "ids", code: "too_many" }] } },
    ],
  });
});

test("lists every driver's jobs for an admin", async ({ env }) => {
  const { admin, own, other, unassigned } = await fleetJobs(env);

  const response = await admin.browser.graphql(listJobs);

  expect(await response.json()).toEqual({
    data: {
      records: {
        edges: [{ node: { id: unassigned } }, { node: { id: other } }, { node: { id: own } }],
      },
    },
  });
});

test("an admin may delete jobs and trucks and update only the job's driver, read in the same query", async ({
  env,
}) => {
  const { admin, own, truck } = await fleetJobs(env);

  const response = await admin.browser.graphql(
    `query Access($job: ID!, $truck: ID!) {
    jobs: recordsByIds(recordType: "acme.fleet.Job", ids: [$job]) { ...Access }
    trucks: recordsByIds(recordType: "acme.fleet.Truck", ids: [$truck]) { ...Access }
  }
  fragment Access on RecordRow { id recordType access { canUpdate canDelete editableFields } }`,
    { job: own, truck },
  );

  const jobAccess = { canUpdate: true, canDelete: true, editableFields: ["driver"] };
  const truckAccess = { canUpdate: false, canDelete: true, editableFields: [] };
  expect(await response.json()).toEqual({
    data: {
      jobs: [{ id: own, recordType: "acme.fleet.Job", access: jobAccess }],
      trucks: [{ id: truck, recordType: "acme.fleet.Truck", access: truckAccess }],
    },
  });
});

test.for(["CONSTRUCTOR", "__PROTO__", "HAS_OWN_PROPERTY"])(
  "refuses to list, read history for, or clone the unknown record type %s",
  async (recordType, { env }) => {
    await env.seed.owner();
    const { browser } = await signInEmployee(env, "Ben", ["ADMIN"]);
    const forbidden = { data: null, errors: [{ extensions: { code: "FORBIDDEN" } }] };

    const list = await browser.graphql(
      "query($type: ID!) { records(recordType: $type) { edges { cursor } } }",
      { type: recordType },
    );
    expect(await list.json()).toMatchObject(forbidden);

    const history = await browser.graphql(
      "query($type: String!, $id: ID!) { recordHistory(recordType: $type, recordId: $id) { edges { cursor } } }",
      { type: recordType, id: missingId },
    );
    expect(await history.json()).toMatchObject(forbidden);

    const clone = await browser.graphql(
      `mutation($input: RecordCloneInput!) {
        records { clone(input: $input) { clone { id } error { __typename } } }
      }`,
      { input: { recordType, id: missingId, name: "Copy" } },
    );
    expect(await clone.json()).toEqual({
      data: { records: { clone: { clone: null, error: { __typename: "InvalidInputError" } } } },
    });
  },
);

test("refuses a page of more than one hundred jobs", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");

  const response = await sam.browser.graphql(
    '{ records(recordType: "acme.fleet.Job", first: 101) { edges { node { id } } } }',
  );

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [
      {
        extensions: {
          code: "INVALID_INPUT",
          fieldErrors: [{ field: "first", code: "out_of_range" }],
        },
      },
    ],
  });
});

test.for([
  {
    name: "records",
    selection: 'records(recordType: "acme.fleet.Job", fields: $fields) { edges { node { id } } }',
  },
  {
    name: "recordsByIds",
    selection:
      'recordsByIds(recordType: "acme.fleet.Job", ids: ["00000000-0000-4000-8000-000000000001"], fields: $fields) { id }',
  },
])("$name refuses more than 100 fields before removing repeats", async ({ selection }, { env }) => {
  const { browser } = await env.signInAsOwner();

  const response = await browser.graphql(`query($fields: [String!]!) { ${selection} }`, {
    fields: Array<string>(101).fill("status"),
  });

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [
      {
        extensions: { code: "INVALID_INPUT", fieldErrors: [{ field: "fields", code: "too_many" }] },
      },
    ],
  });
});

test("names the fields argument when a requested job field is unknown", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");

  const response = await sam.browser.graphql(
    '{ records(recordType: "acme.fleet.Job", fields: ["nope"]) { edges { node { valuesJson } } } }',
  );

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [
      {
        extensions: { code: "INVALID_INPUT", fieldErrors: [{ field: "fields", code: "invalid" }] },
      },
    ],
  });
});

test("returns only the requested job fields in valuesJson", async ({ env }) => {
  const { sam, own, unassigned } = await fleetJobs(env);

  const response = await sam.browser.graphql(
    '{ records(recordType: "acme.fleet.Job", fields: ["status"]) { edges { node { id valuesJson } } } }',
  );

  expect(await response.json()).toEqual({
    data: {
      records: {
        edges: [
          { node: { id: unassigned, valuesJson: { status: "planned" } } },
          { node: { id: own, valuesJson: { status: "driving" } } },
        ],
      },
    },
  });
});

test("resetting the demo workspace removes its jobs and trucks", async ({ env }) => {
  const { browser } = await env.startDemo();
  const database = connectDatabase(env.db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  const driver = await env.seed.employee();
  const truckId = await seedTruck(database.orm, { plate: "ACME 1" });
  const date = "2026-12-04";
  const jobId = await seedJob(database.orm, {
    reference: "J-1",
    date,
    driverId: driver.id,
    truckId,
  });
  await seedJob(database.orm, { reference: "J-2", date, truckId });
  await testTransactor(database.orm)(async (tx) => {
    const records = recordsHandle(database.orm).trusted(tx);
    for (const [recordType, recordId, field, newValue] of [
      ["acme.fleet.Job", jobId, "reference", "J-1"],
      ["acme.fleet.Truck", truckId, "plate", "ACME 1"],
    ] as const) {
      await records.appendHistory(SYSTEM, {
        recordType,
        operation: "CREATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [{ recordId, changes: [{ field, oldValue: null, newValue }] }],
      });
    }
  });

  const response = await browser.post("/api/auth/setup/demo/reset", undefined);

  expect(response.status).toBe(200);
  const remaining = await database.orm.execute(sql`
    select (select count(*)::int from fleet_jobs) as jobs,
           (select count(*)::int from fleet_trucks) as trucks,
           (select count(*)::int from record_history where record_type in ('acme.fleet.Job', 'acme.fleet.Truck')) as history
  `);
  expect(remaining.rows).toEqual([{ jobs: 0, trucks: 0, history: 0 }]);
});

baseTest("a build without the fleet lists no record types for an admin", async ({ env }) => {
  await env.seed.owner();
  const admin = await signInEmployee(env, "Ben", ["ADMIN"]);

  const response = await admin.browser.graphql("{ recordTypes { recordType } }");

  expect(await response.json()).toEqual({ data: { recordTypes: [] } });
});

const listJobs = '{ records(recordType: "acme.fleet.Job") { edges { node { id } } } }';
const missingId = "00000000-0000-4000-8000-000000000001";
const fieldDefaults = { options: [], to: null, filterable: true, sortable: false };
