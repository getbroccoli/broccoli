import type { Browser } from "@broccoli/api/testing";
import { seedAsset, seedItem } from "@broccoli/module-example/testing";
import { databaseFor, expect, exampleTest as test, signInEmployee } from "#test/support";

test("the list and the item page expose the viewer's editable fields", async ({ env }) => {
  await env.seed.owner();
  const profile = await env.seed.permissionProfile({
    grants: [
      { object: "acme.example.item", actions: ["read"], scope: "all" },
      { object: "acme.example.item", actions: ["update"], scope: "all", fields: ["assignee"] },
    ],
  });
  const ben = await signInEmployee(env, "Ben", ["acme.example.COORDINATOR"]);
  const samuel = await signInEmployee(env, "Samuel");
  const limited = await signInEmployee(env, "Jo", [profile.key]);
  const id = await seedItem(databaseFor(env), { reference: "C-4", assigneeId: samuel.id });
  for (const { browser, fields } of [
    { browser: ben.browser, fields: ["assignee", "notes", "points", "done", "status"] },
    { browser: samuel.browser, fields: [] },
    { browser: limited.browser, fields: ["assignee"] },
  ]) {
    const response = await browser.graphql(
      `query($id:ID!){
 recordsByIds(recordType:"acme.example.Item",ids:[$id]){...Fields}
 records(recordType:"acme.example.Item"){edges{node{...Fields}}}
 } fragment Fields on RecordRow {id access{editableFields}}`,
      { id },
    );
    const row = { id, access: { editableFields: fields } };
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

test("an employee opens their item with its values but cannot save a field", async ({ env }) => {
  await env.seed.owner();
  const samuel = await signInEmployee(env, "Samuel");
  const id = await seedItem(databaseFor(env), {
    reference: "C-4",
    assigneeId: samuel.id,
    points: 8,
  });
  const response = await samuel.browser.graphql(
    `query($id:ID!){
 appPage(path:"/items/C-4"){stateJson}
 recordsByIds(recordType:"acme.example.Item",ids:[$id],fields:["done","points","assignee"]){valuesJson}
 }`,
    { id },
  );
  expect(await response.json()).toMatchObject({
    data: {
      appPage: { stateJson: { route: { item: { id } } } },
      recordsByIds: [{ valuesJson: { done: false, points: 8, assignee: samuel.id } }],
    },
  });
  for (const fields of [{ done: true }, { points: 3 }, { assignee: null }]) {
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
