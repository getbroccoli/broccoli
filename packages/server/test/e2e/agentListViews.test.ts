import { seedItem } from "@getbroccoli/module-example/testing";

import {
  type Browser,
  connectedToolAgent,
  createRecord,
  exampleItems,
  exampleTest as test,
  expect,
  signInEmployee,
} from "#test/support";

test("an agent finds the visible names and counts a renamed view with both exclusions", async ({
  env,
}) => {
  const { admin, sam, orm, unassigned } = await exampleItems(env);
  await seedItem(orm, { reference: "Closed", status: "done" });
  await save(admin.browser, {
    builtIn: "open-items",
    name: "Active",
    chips: [
      { field: "status", operator: "notAnyOf", value: ["done"] },
      { field: "assignee", operator: "notAnyOf", value: [sam.id, admin.id] },
    ],
  });
  const agent = await connectedToolAgent(env, admin.browser);
  const path = "/all-items";

  const found = await agent("find_operations", { query: "saved list views" });
  expect(found.structuredContent).toMatchObject({
    operations: expect.arrayContaining(
      ["pageListViews", "recordsInView"].map(
        (operation) => expect.objectContaining({ operation }) as unknown,
      ),
    ) as unknown,
  });
  const names = await agent("run_read", { operation: "pageListViews", values: { path } });
  const page = await agent("run_read", {
    operation: "recordsInView",
    values: { path, name: "Active" },
    fields: "totalCount edges { node { id } }",
  });

  expect(names.structuredContent).toEqual({ result: ["All items", "Active"] });
  expect(page.structuredContent).toEqual({
    result: { totalCount: 1, edges: [{ node: { id: unassigned } }] },
  });
});

test("a personal view uses the page pattern and keeps the addressed asset's filter", async ({
  env,
}) => {
  const { admin, own } = await exampleItems(env);
  await save(
    admin.browser,
    { name: "Mine", chips: [] },
    "page:acme.example:/assets/:asset:acme.example.Item",
  );
  const agent = await connectedToolAgent(env, admin.browser);

  const page = await agent("run_read", {
    operation: "recordsInView",
    values: { path: "/assets/Asset%201", name: " mine " },
    fields: "totalCount edges { node { id } }",
  });

  expect(page.structuredContent).toEqual({
    result: { totalCount: 1, edges: [{ node: { id: own } }] },
  });
});

test("a colleague cannot apply another person's view or count their private records", async ({
  env,
}) => {
  const { admin, sam, unassigned, own } = await exampleItems(env);
  await save(admin.browser, { name: "Private", chips: [] });
  const agent = await connectedToolAgent(env, sam.browser);
  const path = "/all-items";

  const missing = await agent("run_read", {
    operation: "recordsInView",
    values: { path, name: "Private" },
  });
  const visible = await agent("run_read", {
    operation: "recordsInView",
    values: { path, name: "All items" },
    fields: "totalCount edges { node { id } }",
  });

  expect(missing.isError).toBe(true);
  expect(missing.content?.[0]?.text).toContain("No visible view");
  expect(visible.structuredContent).toEqual({
    result: { totalCount: 2, edges: [{ node: { id: unassigned } }, { node: { id: own } }] },
  });
});

test("a personal name matching an untouched built-in is ambiguous", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  await save(browser, { name: "ALL ITEMS", chips: [] });
  const agent = await connectedToolAgent(env, browser);

  const result = await agent("run_read", {
    operation: "recordsInView",
    values: { path: "/all-items", name: "All items" },
  });

  expect(result.isError).toBe(true);
  expect(result.content?.[0]?.text).toContain("More than one visible view");
});

test("a personal inventory view pages through the caller's matching assets", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ida", ["inventory.MANAGER"]);
  const model = await createRecord(browser, "inventory.Model", {
    name: "Laptop",
    manufacturer: "Example",
    category: "c644eef3-1679-48eb-83f7-9baf79e9a004",
  });
  const first = await createRecord(browser, "inventory.Asset", { model });
  const second = await createRecord(browser, "inventory.Asset", { model });
  await save(
    browser,
    { name: "Available", chips: [{ field: "status", operator: "isAnyOf", value: ["IN_STOCK"] }] },
    "page:inventory:/inventory:inventory.Asset",
  );
  const agent = await connectedToolAgent(env, browser);
  const values = { path: "/inventory", name: "Available", first: 1 };
  const page = await agent("run_read", {
    operation: "recordsInView",
    values,
    fields: "totalCount pageInfo { endCursor } edges { node { id } }",
  });
  expect(page.structuredContent).toMatchObject({
    result: { totalCount: 2, edges: [{ node: { id: first } }] },
  });
  const { result } = page.structuredContent as { result: { pageInfo: { endCursor: string } } };
  const next = await agent("run_read", {
    operation: "recordsInView",
    values: { ...values, after: result.pageInfo.endCursor },
    fields: "edges { node { id } }",
  });
  expect(next.structuredContent).toEqual({ result: { edges: [{ node: { id: second } }] } });
});

test("a hidden inventory view is absent from discovery and cannot be applied", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ida", ["inventory.MANAGER"]);
  const response = await browser.graphql(`mutation {
    deleteListView(input: { listId: "page:inventory:/inventory:inventory.Asset", builtIn: "in-stock" }) {
      error { __typename }
    }
  }`);
  expect(await response.json()).toMatchObject({ data: { deleteListView: { error: null } } });
  const agent = await connectedToolAgent(env, browser);
  const path = "/inventory";

  const names = await agent("run_read", { operation: "pageListViews", values: { path } });
  const hidden = await agent("run_read", {
    operation: "recordsInView",
    values: { path, name: "In stock" },
  });

  expect(names.structuredContent).toEqual({
    result: ["All", "Reserved", "Assigned", "Overdue", "Holder leaving"],
  });
  expect(hidden.isError).toBe(true);
  expect(hidden.content?.[0]?.text).toContain("No visible view");
});

async function save(
  browser: Browser,
  view: object,
  listId = "page:acme.example:/all-items:acme.example.Item",
) {
  const response = await browser.graphql(
    `mutation($input: ListViewSaveInput!) { saveListView(input: $input) { error { __typename } } }`,
    { input: { listId, ...view } },
  );
  expect(await response.json()).toMatchObject({ data: { saveListView: { error: null } } });
}
