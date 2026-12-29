import { sql } from "drizzle-orm";

import {
  connectedToolAgent,
  createBrowser,
  exampleTest as test,
  expect,
  ITEM_TYPE,
  itemForSam,
  signInEmployee,
  uploadByLink,
} from "#test/support";

const EXPORT_PATH = "/api/record-exports";

test("a Coordinator downloads the Items export as CSV", async ({ env }) => {
  const { ana } = await itemForSam(env);

  const response = await ana.browser.post(EXPORT_PATH, {
    recordType: ITEM_TYPE,
    fields: ["reference", "status"],
  });

  expect(response.status).toBe(200);
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-type": "text/csv; charset=utf-8",
    "content-disposition": 'attachment; filename="items.csv"',
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
    "cross-origin-resource-policy": "same-origin",
  });
  expect(Buffer.from(await response.arrayBuffer())).toEqual(
    Buffer.from("\uFEFFReference,Status\r\nI-1,Planned\r\n", "utf8"),
  );
});

test("the Items CSV says when a connected agent created an item", async ({ env }) => {
  await env.seed.owner();
  const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const sam = await signInEmployee(env, "Sam", ["acme.example.ITEM_OWNER"], "Vale");
  const agent = await connectedToolAgent(env, sam.browser);
  const imported = await uploadByLink(
    env,
    agent,
    "run_write",
    {
      operation: "recordImports.create",
      values: { recordType: ITEM_TYPE, mapping: { reference: 0 } },
      file: { name: "items.csv" },
    },
    Buffer.from("Reference\nI-1\n"),
  );
  expect(imported.status).toBe(200);
  expect(await imported.json()).toMatchObject({ result: { created: 1 } });

  const items = await sam.browser.graphql(
    `query($recordType: ID!) { records(recordType: $recordType) { edges { node { id } } } }`,
    { recordType: ITEM_TYPE },
  );
  const { data } = (await items.json()) as {
    data: { records: { edges: { node: { id: string } }[] } };
  };
  expect(data.records.edges).toHaveLength(1);
  const itemId = data.records.edges[0]!.node.id;
  const shared = await sam.browser.graphql(
    `mutation($input: AppPageCallInput!) {
      appPages { call(input: $input) { error { __typename } } }
    }`,
    { input: { action: "acme.example.shareItem", valuesJson: { itemId } } },
  );
  expect(await shared.json()).toEqual({ data: { appPages: { call: { error: null } } } });

  const response = await ana.browser.post(EXPORT_PATH, {
    recordType: ITEM_TYPE,
    fields: ["reference", "createdBy"],
  });

  expect(response.status).toBe(200);
  expect(await response.text()).toBe(
    "Reference,Created by\r\nI-1,Sam Vale through their agent\r\n",
  );
});

test("refuses an export without a browser session", async ({ env }) => {
  const response = await createBrowser(env.url).post(EXPORT_PATH, {
    recordType: ITEM_TYPE,
    fields: ["reference"],
  });

  expect(response.status).toBe(401);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ error: "Sign in to continue.", code: "unauthenticated" });
});

test("refuses an export sent with an Authorization header even with session cookies", async ({
  env,
}) => {
  const { ana } = await itemForSam(env);

  const response = await ana.browser.post(
    EXPORT_PATH,
    { recordType: ITEM_TYPE, fields: ["reference"] },
    { authorization: "Bearer test" },
  );

  expect(response.status).toBe(401);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ error: "Sign in to continue.", code: "unauthenticated" });
});

test("refuses an export of Assets to an employee with no grant on them", async ({ env }) => {
  const { sam } = await itemForSam(env);

  const response = await sam.browser.post(EXPORT_PATH, {
    recordType: "acme.example.Asset",
    fields: ["name"],
  });

  expect(response.status).toBe(403);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    error: "You cannot export these records.",
    code: "forbidden",
  });
});

test("refuses an export naming a field Items do not have", async ({ env }) => {
  const { ana } = await itemForSam(env);

  const response = await ana.browser.post(EXPORT_PATH, {
    recordType: ITEM_TYPE,
    fields: ["missing"],
  });

  expect(response.status).toBe(400);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    error: "The export request is invalid.",
    code: "invalid_input",
  });
});

test("refuses an export of more than 10,000 Items", async ({ env }) => {
  const { ana, orm } = await itemForSam(env);
  await orm.execute(sql`
    insert into example_items (reference, status)
    select 'Bulk ' || n, 'planned' from generate_series(1, 10001) as n
  `);

  const response = await ana.browser.post(EXPORT_PATH, {
    recordType: ITEM_TYPE,
    fields: ["reference"],
  });

  expect(response.status).toBe(400);
  expect(response.headers.get("content-type")).not.toContain("text/csv");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    error: "This export has more than 10,000 rows. Narrow the filters and try again.",
    code: "too_many_rows",
  });
});
