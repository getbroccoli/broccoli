import { onTestFinished } from "vitest";
import { seedItem } from "@getbroccoli/module-example/testing";
import { recordsHandle } from "@getbroccoli/api/testing";

import {
  connectDatabase,
  createLogger,
  expect,
  type TestEnv,
  exampleItems,
  exampleTest as test,
  SYSTEM,
  testTransactor,
} from "#test/support";

test("returns the item and hides its asset through both item history queries", async ({ env }) => {
  const { orm, sam, own, asset } = await exampleItems(env);
  const records = recordsHandle(orm);
  const [line] = await testTransactor(orm)((tx) =>
    records.trusted(tx).appendHistory(SYSTEM, {
      recordType: "acme.example.Item",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [
        {
          recordId: own,
          changes: [
            { field: "assignee", oldValue: null, newValue: sam.id, newLabel: "Sam" },
            { field: "asset", oldValue: null, newValue: asset, newLabel: "Asset 1" },
          ],
        },
      ],
    }),
  );

  const response = await sam.browser.graphql(
    `query History($id: ID!) {
    recordHistory(recordType: "acme.example.Item", recordId: $id) { ...ItemHistory }
    recordsByIds(recordType: "acme.example.Item", ids: [$id]) { history { ...ItemHistory } }
  }
  fragment ItemHistory on RecordChangeConnection {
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
          record: {
            __typename: "RecordRow",
            id: own,
            recordType: "acme.example.Item",
            title: "I-3",
          },
          changes: [
            { field: "assignee", newValue: sam.id, newLabel: "Sam", newHidden: false },
            { field: "asset", newValue: null, newLabel: null, newHidden: true },
          ],
        },
      },
    ],
  };
  expect(await response.json()).toEqual({
    data: { recordHistory: history, recordsByIds: [{ history }] },
  });
});

test("keeps the name a deleted location had in an item's history", async ({ env }) => {
  const { orm, sam, own } = await exampleItems(env);
  const deletedLocation = "01a28b53-fa17-7aa6-bc1c-f9aaf4964310";
  await testTransactor(orm)((tx) =>
    recordsHandle(orm)
      .trusted(tx)
      .appendHistory(SYSTEM, {
        recordType: "acme.example.Item",
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [
          {
            recordId: own,
            changes: [
              {
                field: "location",
                oldValue: null,
                newValue: deletedLocation,
                newLabel: "London office",
              },
            ],
          },
        ],
      }),
  );

  const response = await sam.browser.graphql(
    `query History($id: ID!) {
      recordHistory(recordType: "acme.example.Item", recordId: $id) {
        edges { node { changes { field newLabel newHidden } } }
      }
    }`,
    { id: own },
  );

  expect(await response.json()).toEqual({
    data: {
      recordHistory: {
        edges: [
          {
            node: { changes: [{ field: "location", newLabel: "London office", newHidden: false }] },
          },
        ],
      },
    },
  });
});

test("labels each member line of an item's history", async ({ env }) => {
  const { orm, sam, own } = await exampleItems(env);
  await testTransactor(orm)((tx) =>
    recordsHandle(orm)
      .trusted(tx)
      .appendHistory(SYSTEM, {
        recordType: "acme.example.Item",
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [
          {
            recordId: own,
            changes: [{ field: "members", oldValue: null, newValue: sam.id, newLabel: "Sam" }],
          },
        ],
      }),
  );

  const response = await sam.browser.graphql(
    `query($id:ID!){recordHistory(recordType:"acme.example.Item",recordId:$id){edges{node{changes{field newValue newLabel newHidden}}}}}`,
    { id: own },
  );

  expect(await response.json()).toEqual({
    data: {
      recordHistory: {
        edges: [
          {
            node: {
              changes: [{ field: "members", newValue: sam.id, newLabel: "Sam", newHidden: false }],
            },
          },
        ],
      },
    },
  });
});

test("returns the valid item history page when another alias requests an invalid size", async ({
  env,
}) => {
  const { orm, sam, own } = await exampleItems(env);
  const [line] = await testTransactor(orm)((tx) =>
    recordsHandle(orm)
      .trusted(tx)
      .appendHistory(SYSTEM, {
        recordType: "acme.example.Item",
        operation: "CREATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [
          { recordId: own, changes: [{ field: "reference", oldValue: null, newValue: "I-3" }] },
        ],
      }),
  );

  const response = await sam.browser.graphql(
    `query History($id: ID!) {
    recordHistory(recordType: "acme.example.Item", recordId: $id) { edges { node {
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

test.for(["acme.example.item", "ACME.EXAMPLE.ITEM"])(
  "refuses history for the differently cased item type %s",
  async (recordType, { env }) => {
    const { sam, own } = await exampleItems(env);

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
  const response = await readHundredItemHistories(env, 60, 50);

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
  const response = await readHundredItemHistories(env, 100, 100);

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

async function readHundredItemHistories(env: TestEnv, a: number, b: number) {
  const { browser } = await env.signInAsOwner();
  const database = connectDatabase(env.db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  for (let i = 0; i < 100; i++) {
    await seedItem(database.orm, { reference: `I-${i}`, date: "2026-12-04" });
  }
  const response = await browser.graphql(
    `query History($a: Int!, $b: Int!) {
    records(recordType: "acme.example.Item", first: 100) { edges { node {
      a: history(first: $a) { edges { node { id } } }
      b: history(first: $b) { edges { node { id } } }
    } } }
  }`,
    { a, b },
  );
  return response.json() as Promise<{ data: unknown; errors?: unknown[] }>;
}
