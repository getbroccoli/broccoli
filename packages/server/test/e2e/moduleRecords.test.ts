import { onTestFinished } from "vitest";
import { recordsHandle } from "@broccoli/api/testing";
import { seedJob, seedTruck } from "@broccoli/module-fleet/testing";

import {
  connectDatabase,
  createLogger,
  expect,
  optionalModules,
  signInEmployee,
  SYSTEM,
  test,
  TestEnv,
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
            { ...fieldDefaults, name: "date", label: "Date", kind: "DATE" },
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

test("returns read-only access for jobs and trucks in the same query", async ({ env }) => {
  const { admin, own, truck } = await fleetJobs(env);

  const response = await admin.browser.graphql(
    `query Access($job: ID!, $truck: ID!) {
    jobs: recordsByIds(recordType: "acme.fleet.Job", ids: [$job]) { ...Access }
    trucks: recordsByIds(recordType: "acme.fleet.Truck", ids: [$truck]) { ...Access }
  }
  fragment Access on RecordRow { id recordType access { canUpdate canDelete editableFields } }`,
    { job: own, truck },
  );

  const access = { canUpdate: false, canDelete: false, editableFields: [] };
  expect(await response.json()).toEqual({
    data: {
      jobs: [{ id: own, recordType: "acme.fleet.Job", access }],
      trucks: [{ id: truck, recordType: "acme.fleet.Truck", access }],
    },
  });
});

test("returns the job and hides its truck through both job history queries", async ({ env }) => {
  const { orm, sam, own, truck } = await fleetJobs(env);
  const records = recordsHandle(orm);
  const [line] = await testTransactor(orm)((tx) =>
    records.trusted(tx).appendHistory(SYSTEM, {
      recordType: "acme.fleet.Job",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [
        {
          recordId: own,
          changes: [
            { field: "driver", oldValue: null, newValue: sam.id, newLabel: "Sam" },
            { field: "truck", oldValue: null, newValue: truck, newLabel: "ACME 1" },
          ],
        },
      ],
    }),
  );

  const response = await sam.browser.graphql(
    `query History($id: ID!) {
    recordHistory(recordType: "acme.fleet.Job", recordId: $id) { ...JobHistory }
    recordsByIds(recordType: "acme.fleet.Job", ids: [$id]) { history { ...JobHistory } }
  }
  fragment JobHistory on RecordChangeConnection {
    edges { node { id record { __typename ... on RecordRow { id recordType title } }
      changes { field newValue newLabel newHidden }
    } }
  }`,
    { id: own },
  );

  const history = {
    edges: [
      {
        node: {
          id: line!.id,
          record: { __typename: "RecordRow", id: own, recordType: "acme.fleet.Job", title: "J-3" },
          changes: [
            { field: "driver", newValue: sam.id, newLabel: "Sam", newHidden: false },
            { field: "truck", newValue: null, newLabel: null, newHidden: true },
          ],
        },
      },
    ],
  };
  expect(await response.json()).toEqual({
    data: { recordHistory: history, recordsByIds: [{ history }] },
  });
});

test.for(["acme.fleet.job", "ACME.FLEET.JOB"])(
  "refuses history for the differently cased job type %s",
  async (recordType, { env }) => {
    const { sam, own } = await fleetJobs(env);

    const response = await sam.browser.graphql(
      `query History($type: String!, $id: ID!) {
    recordHistory(recordType: $type, recordId: $id) { edges { node { id } } }
  }`,
      { type: recordType, id: own },
    );

    expect(await response.json()).toMatchObject({
      data: null,
      errors: [{ extensions: { code: "FORBIDDEN" } }],
    });
  },
);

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

test("a build without the fleet lists no record types for an admin", async () => {
  const env = await TestEnv.start({ modules: optionalModules({ timeOff: true }) });
  try {
    await env.seed.owner();
    const admin = await signInEmployee(env, "Ben", ["ADMIN"]);

    const response = await admin.browser.graphql("{ recordTypes { recordType } }");

    expect(await response.json()).toEqual({ data: { recordTypes: [] } });
  } finally {
    await env.stop();
  }
});

const listJobs = '{ records(recordType: "acme.fleet.Job") { edges { node { id } } } }';
const missingId = "00000000-0000-4000-8000-000000000001";
const fieldDefaults = { options: [], to: null, filterable: false, sortable: false };

async function fleetJobs(env: TestEnv) {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");
  const admin = await signInEmployee(env, "Ben", ["ADMIN"]);
  const database = connectDatabase(env.db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  const { orm } = database;
  const date = "2026-12-04";
  const truck = await seedTruck(orm, { plate: "ACME 1" });
  const own = await seedJob(orm, {
    reference: "J-3",
    date,
    driverId: sam.id,
    truckId: truck,
    status: "driving",
  });
  const other = await seedJob(orm, { reference: "J-2", date, driverId: admin.id });
  const unassigned = await seedJob(orm, { reference: "J-1", date });
  return { orm, sam, admin, own, other, unassigned, truck };
}
