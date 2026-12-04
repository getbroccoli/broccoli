import { onTestFinished } from "vitest";
import { seedJob } from "@broccoli/module-fleet/testing";
import { recordsHandle } from "@broccoli/api/testing";

import {
  connectDatabase,
  createLogger,
  expect,
  type TestEnv,
  fleetJobs,
  fleetTest as test,
  SYSTEM,
  testTransactor,
} from "#test/support";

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

test("returns the valid job history page when another alias requests an invalid size", async ({
  env,
}) => {
  const { orm, sam, own } = await fleetJobs(env);
  const [line] = await testTransactor(orm)((tx) =>
    recordsHandle(orm)
      .trusted(tx)
      .appendHistory(SYSTEM, {
        recordType: "acme.fleet.Job",
        operation: "CREATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [
          { recordId: own, changes: [{ field: "reference", oldValue: null, newValue: "J-3" }] },
        ],
      }),
  );

  const response = await sam.browser.graphql(
    `query History($id: ID!) {
    recordHistory(recordType: "acme.fleet.Job", recordId: $id) { edges { node {
      valid: record { a: history(first: 1) { edges { node { id } } } }
      invalid: record { b: history(first: 0) { edges { node { id } } } }
    } } }
  }`,
    { id: own },
  );

  expect(await response.json()).toMatchObject({
    data: {
      recordHistory: {
        edges: [{ node: { valid: { a: { edges: [{ node: { id: line!.id } }] } }, invalid: null } }],
      },
    },
    errors: [
      {
        path: ["recordHistory", "edges", 0, "node", "invalid", "b"],
        extensions: { code: "INVALID_INPUT" },
      },
    ],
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

test("refuses distinct history pages whose combined size exceeds 10,000 lines", async ({ env }) => {
  const response = await readHundredJobHistories(env, 60, 50);

  expect(response.data).toBeNull();
  expect(response.errors?.length).toBeGreaterThan(0);
  for (const error of response.errors!) {
    expect(error).toMatchObject({
      extensions: {
        code: "INVALID_INPUT",
        fieldErrors: [{ field: "first", code: "out_of_range" }],
      },
    });
  }
});

test("counts the same history page only once across aliases at the 10,000-line limit", async ({
  env,
}) => {
  const response = await readHundredJobHistories(env, 100, 100);

  expect(response).toEqual({
    data: {
      records: {
        edges: Array.from({ length: 100 }, () => ({
          node: { a: { edges: [] }, b: { edges: [] } },
        })),
      },
    },
  });
});

async function readHundredJobHistories(env: TestEnv, a: number, b: number) {
  const { browser } = await env.signInAsOwner();
  const database = connectDatabase(env.db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  for (let i = 0; i < 100; i++) {
    await seedJob(database.orm, { reference: `J-${i}`, date: "2026-12-04" });
  }
  const response = await browser.graphql(
    `query History($a: Int!, $b: Int!) {
    records(recordType: "acme.fleet.Job", first: 100) { edges { node {
      a: history(first: $a) { edges { node { id } } }
      b: history(first: $b) { edges { node { id } } }
    } } }
  }`,
    { a, b },
  );
  return response.json() as Promise<{ data: unknown; errors?: unknown[] }>;
}
