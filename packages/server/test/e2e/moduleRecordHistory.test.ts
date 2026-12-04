import { recordsHandle } from "@broccoli/api/testing";

import { expect, fleetJobs, fleetTest as test, SYSTEM, testTransactor } from "#test/support";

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
