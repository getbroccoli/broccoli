import type { Browser } from "@getbroccoli/api/testing";
import { seedAsset, seedItem } from "@getbroccoli/module-example/testing";
import { databaseFor, expect, exampleTest as test, signInEmployee } from "#test/support";

test("the list and the item page tell whether the viewer may update the item", async ({ env }) => {
  await env.seed.owner();
  const ben = await signInEmployee(env, "Ben", ["acme.example.COORDINATOR"]);
  const samuel = await signInEmployee(env, "Samuel");
  const id = await seedItem(databaseFor(env), { reference: "C-4", assigneeId: samuel.id });
  for (const { browser, canUpdate } of [
    { browser: ben.browser, canUpdate: true },
    { browser: samuel.browser, canUpdate: false },
  ]) {
    const response = await browser.graphql(
      `query($id:ID!){
 recordsByIds(recordType:"acme.example.Item",ids:[$id]){...Access}
 records(recordType:"acme.example.Item"){edges{node{...Access}}}
 } fragment Access on RecordRow {id access{canUpdate}}`,
      { id },
    );
    const row = { id, access: { canUpdate } };
    expect(await response.json()).toEqual({
      data: { recordsByIds: [row], records: { edges: [{ node: row }] } },
    });
  }
});

test("a coordinator's three page saves persist in item history in order", async ({ env }) => {
  await env.seed.owner();
  const ben = await signInEmployee(env, "Ben", ["acme.example.COORDINATOR"]);
  const samuel = await signInEmployee(env, "Samuel");
  const orm = databaseFor(env);
  const assetId = await seedAsset(orm, { name: "Van" });
  const id = await seedItem(orm, { reference: "C-4", assetId, points: 8 });
  const pages = await ben.browser.graphql(
    `{asset:appPage(path:"/assets/Van"){stateJson} item:appPage(path:"/items/C-4"){stateJson}}`,
  );
  expect(await pages.json()).toMatchObject({
    data: {
      asset: { stateJson: { route: { asset: { id: assetId } } } },
      item: { stateJson: { route: { item: { id } } } },
    },
  });
  for (const fields of [{ done: true }, { points: 3 }, { assignee: samuel.id }]) {
    expect(await update(ben.browser, id, fields)).toEqual({
      data: { appPages: { call: { resultJson: null, error: null } } },
    });
  }
  const response = await ben.browser.graphql(
    `query($id:ID!){
 recordsByIds(recordType:"acme.example.Item",ids:[$id],fields:["done","points","assignee"]){valuesJson}
 recordHistory(recordType:"acme.example.Item",recordId:$id){edges{node{changes{field}}}}
 }`,
    { id },
  );
  expect(await response.json()).toEqual({
    data: {
      recordsByIds: [{ valuesJson: { done: true, points: 3, assignee: samuel.id } }],
      recordHistory: {
        edges: ["assignee", "points", "done"].map((field) => ({ node: { changes: [{ field }] } })),
      },
    },
  });
});

test("a coordinator's member and asset saves persist in item history in order", async ({ env }) => {
  await env.seed.owner();
  const ben = await signInEmployee(env, "Ben", ["acme.example.COORDINATOR"]);
  const samuel = await signInEmployee(env, "Samuel");
  const orm = databaseFor(env);
  const van = await seedAsset(orm, { name: "Van" });
  const truck = await seedAsset(orm, { name: "Truck" });
  const id = await seedItem(orm, { reference: "C-4", assetId: van });
  for (const fields of [
    { members: [samuel.id, ben.id] },
    { members: [ben.id] },
    { asset: truck },
  ]) {
    expect(await update(ben.browser, id, fields)).toEqual({
      data: { appPages: { call: { resultJson: null, error: null } } },
    });
  }
  const response = await ben.browser.graphql(
    `query($id:ID!){
 recordsByIds(recordType:"acme.example.Item",ids:[$id],fields:["members","asset"]){valuesJson}
 recordHistory(recordType:"acme.example.Item",recordId:$id){edges{node{changes{field oldValue newValue}}}}
 }`,
    { id },
  );
  expect(await response.json()).toEqual({
    data: {
      recordsByIds: [{ valuesJson: { members: [ben.id], asset: truck } }],
      recordHistory: {
        edges: [
          { node: { changes: [{ field: "asset", oldValue: van, newValue: truck }] } },
          { node: { changes: [{ field: "members", oldValue: samuel.id, newValue: null }] } },
          {
            node: {
              changes: [
                { field: "members", oldValue: null, newValue: samuel.id },
                { field: "members", oldValue: null, newValue: ben.id },
              ],
            },
          },
        ],
      },
    },
  });
});

test("a coordinator's empty or unknown status is refused naming the status field", async ({
  env,
}) => {
  await env.seed.owner();
  const ben = await signInEmployee(env, "Ben", ["acme.example.COORDINATOR"]);
  const id = await seedItem(databaseFor(env), { reference: "C-4", status: "active" });
  for (const status of ["", "lost"]) {
    const response = await ben.browser.graphql(
      `mutation($input:AppPageCallInput!){
 appPages{call(input:$input){resultJson error{__typename ...on InvalidInputError{fields{field code}}}}}
 }`,
      { input: { action: "acme.example.updateItem", valuesJson: { itemId: id, status } } },
    );
    expect(await response.json()).toEqual({
      data: {
        appPages: {
          call: {
            resultJson: null,
            error: {
              __typename: "InvalidInputError",
              fields: [{ field: "status", code: "invalid_value" }],
            },
          },
        },
      },
    });
  }
  const response = await ben.browser.graphql(
    `query($id:ID!){recordsByIds(recordType:"acme.example.Item",ids:[$id],fields:["status"]){valuesJson}}`,
    { id },
  );
  expect(await response.json()).toEqual({
    data: { recordsByIds: [{ valuesJson: { status: "active" } }] },
  });
});

test("a coordinator's taken reference is refused with the action's message under the reference field", async ({
  env,
}) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ben", ["acme.example.COORDINATOR"]);
  const orm = databaseFor(env);
  const original = { reference: "C-4", status: "planned", points: 8, notes: "Original" } as const;
  const itemId = await seedItem(orm, original);
  await seedItem(orm, { reference: "C-5" });

  const response = await browser.graphql(
    `mutation($input:AppPageCallInput!){
      appPages{call(input:$input){error{__typename ...on InvalidInputError{fields{field code message}}}}}
    }`,
    {
      input: {
        action: "acme.example.saveItem",
        valuesJson: { itemId, reference: "C-5", status: "active", points: 3, notes: "Revised" },
      },
    },
  );
  expect(await response.json()).toEqual({
    data: {
      appPages: {
        call: {
          error: {
            __typename: "InvalidInputError",
            fields: [
              { field: "reference", code: "taken", message: "Another item has this reference." },
            ],
          },
        },
      },
    },
  });
  const after = await browser.graphql(
    `query($id:ID!){
      recordsByIds(recordType:"acme.example.Item",ids:[$id],fields:["reference","status","points","notes"]){valuesJson}
      recordHistory(recordType:"acme.example.Item",recordId:$id){edges{node{changes{field}}}}
    }`,
    { id: itemId },
  );
  expect(await after.json()).toEqual({
    data: { recordsByIds: [{ valuesJson: original }], recordHistory: { edges: [] } },
  });
});

test("a coordinator renames an asset from its title", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ben", [
    "acme.example.COORDINATOR",
    "acme.example.ASSET_MANAGER",
  ]);
  const assetId = await seedAsset(databaseFor(env), { name: "Van" });
  const before = await browser.graphql(`{appPage(path:"/assets/Van"){specJson}}`);
  const { data } = (await before.json()) as {
    data: { appPage: { specJson: { root: string; elements: Record<string, unknown> } } };
  };
  const spec = data.appPage.specJson;
  expect(spec.elements[spec.root]).toMatchObject({ props: { titleField: "name" } });
  expect(Object.values(spec.elements)).toContainEqual(
    expect.objectContaining({
      type: "RecordForm",
      props: expect.objectContaining({ fields: ["name"] }),
      on: expect.objectContaining({
        change: expect.objectContaining({
          action: "call",
          params: expect.objectContaining({
            name: "acme.example.renameAsset",
            then: { navigate: { page: "/assets/:asset", params: { asset: { $result: "name" } } } },
          }),
        }),
      }),
    }),
  );
  const saved = await browser.graphql(
    `mutation($input:AppPageCallInput!){appPages{call(input:$input){resultJson error{__typename}}}}`,
    { input: { action: "acme.example.renameAsset", valuesJson: { assetId, name: "Truck" } } },
  );
  expect(await saved.json()).toEqual({
    data: { appPages: { call: { resultJson: { name: "Truck" }, error: null } } },
  });
  const after = await browser.graphql(`{appPage(path:"/assets/Truck"){stateJson}}`);
  expect(await after.json()).toMatchObject({
    data: { appPage: { stateJson: { route: { asset: { id: assetId, title: "Truck" } } } } },
  });
});

test("an employee opens their item with its values but cannot save a field", async ({ env }) => {
  await env.seed.owner();
  const samuel = await signInEmployee(env, "Samuel");
  const orm = databaseFor(env);
  const assetId = await seedAsset(orm, { name: "Van" });
  const id = await seedItem(orm, {
    reference: "C-4",
    assigneeId: samuel.id,
    points: 8,
    assetId,
    memberIds: [samuel.id],
  });
  const response = await samuel.browser.graphql(
    `query($id:ID!){
 appPage(path:"/items/C-4"){stateJson}
 recordsByIds(recordType:"acme.example.Item",ids:[$id],fields:["done","points","assignee","members","asset"]){valuesJson}
 }`,
    { id },
  );
  expect(await response.json()).toMatchObject({
    data: {
      appPage: { stateJson: { route: { item: { id } } } },
      recordsByIds: [
        {
          valuesJson: {
            done: false,
            points: 8,
            assignee: samuel.id,
            members: [samuel.id],
            asset: assetId,
          },
        },
      ],
    },
  });
  for (const fields of [
    { done: true },
    { points: 3 },
    { assignee: null },
    { members: [] },
    { asset: null },
  ]) {
    expect(await update(samuel.browser, id, fields)).toMatchObject({
      errors: [{ extensions: { code: "FORBIDDEN" } }],
    });
  }
});

async function update(browser: Browser, itemId: string, fields: object) {
  const response = await browser.graphql(
    `mutation($input:AppPageCallInput!){
 appPages{call(input:$input){resultJson error{__typename}}}
 }`,
    { input: { action: "acme.example.updateItem", valuesJson: { itemId, ...fields } } },
  );
  return response.json();
}
