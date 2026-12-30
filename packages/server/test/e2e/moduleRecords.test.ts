import { sql } from "drizzle-orm";
import { onTestFinished } from "vitest";
import { recordsHandle } from "@getbroccoli/api/testing";
import { seedItem, seedAsset } from "@getbroccoli/module-example/testing";

import {
  connectDatabase,
  createLogger,
  databaseFor,
  expect,
  exampleItems,
  exampleTest as test,
  signInEmployee,
  SYSTEM,
  test as baseTest,
  testTransactor,
} from "#test/support";

test("lists the employee's assigned items and unassigned items", async ({ env }) => {
  const { sam, own, unassigned } = await exampleItems(env);

  const response = await sam.browser.graphql(listItems);

  expect(await response.json()).toEqual({
    data: { records: { edges: [{ node: { id: unassigned } }, { node: { id: own } }] } },
  });
});

test("returns readable items in the order requested, skipping malformed and missing ids", async ({
  env,
}) => {
  const { sam, own, other, unassigned } = await exampleItems(env);

  const response = await sam.browser.graphql(
    `query Items($ids: [ID!]!) {
    recordsByIds(recordType: "acme.example.Item", ids: $ids) { id }
  }`,
    { ids: [own, other, unassigned, missingId, "not-a-uuid"] },
  );

  expect(await response.json()).toEqual({
    data: { recordsByIds: [{ id: own }, { id: unassigned }] },
  });
});

test("refuses more than 1,000 record ids before removing repeats", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");
  const ids = Array<string>(1001).fill(missingId);

  const response = await sam.browser.graphql(
    `query($ids: [ID!]!) { recordsByIds(recordType: "acme.example.Item", ids: $ids) { id } }`,
    { ids },
  );

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [
      { extensions: { code: "INVALID_INPUT", fieldErrors: [{ field: "ids", code: "too_many" }] } },
    ],
  });
});

test("lists every assignee's items for an admin", async ({ env }) => {
  const { admin, own, other, unassigned } = await exampleItems(env);

  const response = await admin.browser.graphql(listItems);

  expect(await response.json()).toEqual({
    data: {
      records: {
        edges: [{ node: { id: unassigned } }, { node: { id: other } }, { node: { id: own } }],
      },
    },
  });
});

test("refuses a page of more than one hundred items", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");

  const response = await sam.browser.graphql(
    '{ records(recordType: "acme.example.Item", first: 101) { edges { node { id } } } }',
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
    selection:
      'records(recordType: "acme.example.Item", fields: $fields) { edges { node { id } } }',
  },
  {
    name: "recordsByIds",
    selection:
      'recordsByIds(recordType: "acme.example.Item", ids: ["00000000-0000-4000-8000-000000000001"], fields: $fields) { id }',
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

test("names the fields argument when a requested item field is unknown", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");

  const response = await sam.browser.graphql(
    '{ records(recordType: "acme.example.Item", fields: ["nope"]) { edges { node { valuesJson } } } }',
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

test("returns only the requested item fields in valuesJson", async ({ env }) => {
  const { sam, own, unassigned } = await exampleItems(env);

  const response = await sam.browser.graphql(
    '{ records(recordType: "acme.example.Item", fields: ["status"]) { edges { node { id valuesJson } } } }',
  );

  expect(await response.json()).toEqual({
    data: {
      records: {
        edges: [
          { node: { id: unassigned, valuesJson: { status: "planned" } } },
          { node: { id: own, valuesJson: { status: "active" } } },
        ],
      },
    },
  });
});

test("returns an item's members as employee ids, and an empty list when it has none", async ({
  env,
}) => {
  const { orm, sam, admin, unassigned } = await exampleItems(env);
  const id = await seedItem(orm, { reference: "I-4", memberIds: [sam.id, admin.id] });

  const response = await admin.browser.graphql(
    `query($ids:[ID!]!){recordsByIds(recordType:"acme.example.Item",ids:$ids,fields:["members"]){valuesJson}}`,
    { ids: [id, unassigned] },
  );

  expect(await response.json()).toEqual({
    data: {
      recordsByIds: [
        { valuesJson: { members: [sam.id, admin.id] } },
        { valuesJson: { members: [] } },
      ],
    },
  });
});

test("resetting the demo workspace removes its items and assets", async ({ env }) => {
  const { browser } = await env.startDemo();
  const database = connectDatabase(env.db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  const assignee = await env.seed.employee();
  const assetId = await seedAsset(database.orm, { name: "Asset 1" });
  const date = "2026-12-04";
  const itemId = await seedItem(database.orm, {
    reference: "I-1",
    date,
    assigneeId: assignee.id,
    assetId,
  });
  await seedItem(database.orm, { reference: "I-2", date, assetId });
  await testTransactor(database.orm)(async (tx) => {
    const records = recordsHandle(database.orm).trusted(tx);
    for (const [recordType, recordId, field, newValue] of [
      ["acme.example.Item", itemId, "reference", "I-1"],
      ["acme.example.Asset", assetId, "name", "Asset 1"],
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
    select (select count(*)::int from example_items) as items,
           (select count(*)::int from example_assets) as assets,
           (select count(*)::int from record_history where record_type in ('acme.example.Item', 'acme.example.Asset')) as history
  `);
  expect(remaining.rows).toEqual([{ items: 0, assets: 0, history: 0 }]);
});

baseTest(
  "without the example module an admin sees locations, expenses, claims and inventory, and the example journal is absent",
  async ({ env }) => {
    await env.seed.owner();
    const admin = await signInEmployee(env, "Ben", ["ADMIN"]);

    const response = await admin.browser.graphql("{ recordTypes { recordType } }");

    expect(await response.json()).toEqual({
      data: {
        recordTypes: [
          { recordType: "LOCATION" },
          { recordType: "expenses.Expense" },
          { recordType: "expenses.Claim" },
          { recordType: "inventory.Asset" },
          { recordType: "inventory.Model" },
          { recordType: "inventory.Category" },
          { recordType: "inventory.Holding" },
        ],
      },
    });
    const result = await databaseFor(env).execute(
      sql`select to_regclass('drizzle.__example_migrations') as journal`,
    );
    expect(result.rows).toEqual([{ journal: null }]);
  },
);

const listItems = '{ records(recordType: "acme.example.Item") { edges { node { id } } } }';
const missingId = "00000000-0000-4000-8000-000000000001";
