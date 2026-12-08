/* eslint-disable max-lines -- records, their fields and access over HTTP in one file. */
import { sql } from "drizzle-orm";
import { onTestFinished } from "vitest";
import { recordsHandle } from "@broccoli/api/testing";
import { seedItem, seedAsset } from "@broccoli/module-example/testing";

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
          recordType: "acme.example.Item",
          module: "acme.example",
          label: "Item",
          labelPlural: "Items",
          titleField: "reference",
          fields: [
            { ...fieldDefaults, name: "reference", label: "Reference", kind: "TEXT" },
            {
              ...fieldDefaults,
              name: "asset",
              label: "Asset",
              kind: "LINK",
              to: "acme.example.Asset",
            },
            { ...fieldDefaults, name: "assignee", label: "Assignee", kind: "PERSON" },
            { ...fieldDefaults, name: "coordinator", label: "Coordinator", kind: "PERSON" },
            { ...fieldDefaults, name: "date", label: "Date", kind: "DATE", sortable: true },
            {
              ...fieldDefaults,
              name: "status",
              label: "Status",
              kind: "CHOICE",
              options: [
                { id: "planned", label: "Planned" },
                { id: "active", label: "Active" },
                { id: "done", label: "Done" },
              ],
            },
            {
              ...fieldDefaults,
              name: "notes",
              label: "Notes",
              kind: "MARKDOWN",
              filterable: false,
            },
          ],
        },
      ],
    },
  });
});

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

test("refuses an assignee who asks to list assets", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");

  const response = await sam.browser.graphql(
    '{ records(recordType: "acme.example.Asset") { edges { node { id } } } }',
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

test("an admin may delete items and assets and update only the item's assignee, read in the same query", async ({
  env,
}) => {
  const { admin, own, asset } = await exampleItems(env);

  const response = await admin.browser.graphql(
    `query Access($item: ID!, $asset: ID!) {
    items: recordsByIds(recordType: "acme.example.Item", ids: [$item]) { ...Access }
    assets: recordsByIds(recordType: "acme.example.Asset", ids: [$asset]) { ...Access }
  }
  fragment Access on RecordRow { id recordType access { canUpdate canDelete editableFields } }`,
    { item: own, asset },
  );

  const itemAccess = { canUpdate: true, canDelete: true, editableFields: ["assignee", "notes"] };
  const assetAccess = { canUpdate: false, canDelete: true, editableFields: [] };
  expect(await response.json()).toEqual({
    data: {
      items: [{ id: own, recordType: "acme.example.Item", access: itemAccess }],
      assets: [{ id: asset, recordType: "acme.example.Asset", access: assetAccess }],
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
  "without the example module an admin sees no record types and its migration journal is absent",
  async ({ env }) => {
    await env.seed.owner();
    const admin = await signInEmployee(env, "Ben", ["ADMIN"]);

    const response = await admin.browser.graphql("{ recordTypes { recordType } }");

    expect(await response.json()).toEqual({ data: { recordTypes: [] } });
    const result = await databaseFor(env).execute(
      sql`select to_regclass('drizzle.__example_migrations') as journal`,
    );
    expect(result.rows).toEqual([{ journal: null }]);
  },
);

const listItems = '{ records(recordType: "acme.example.Item") { edges { node { id } } } }';
const missingId = "00000000-0000-4000-8000-000000000001";
const fieldDefaults = { options: [], to: null, filterable: true, sortable: false };
