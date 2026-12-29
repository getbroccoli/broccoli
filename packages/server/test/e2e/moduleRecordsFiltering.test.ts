import { seedItem } from "@getbroccoli/module-example/testing";

import {
  type Browser,
  expect,
  exampleItems,
  exampleTest as test,
  signInEmployee,
} from "#test/support";

test("pages through one day's planned and active items for an admin", async ({ env }) => {
  const { orm, admin, own, other, unassigned } = await exampleItems(env);
  await seedItem(orm, { reference: "A", date: "2026-12-04", status: "done" });
  await seedItem(orm, { reference: "B", date: "2026-12-05", status: "planned" });
  const filter = [
    { field: "status", inJson: ["planned", "active"] },
    { field: "date", fromJson: "2026-12-04", toJson: "2026-12-04" },
  ];

  const first = await itemPage(admin.browser, { first: 2, filter });
  expect(first.edges.map(({ node }) => node.id)).toEqual([unassigned, other]);
  expect(first.pageInfo.hasNextPage).toBe(true);
  const second = await itemPage(admin.browser, {
    first: 2,
    filter,
    after: first.pageInfo.endCursor,
  });
  expect(second.edges.map(({ node }) => node.id)).toEqual([own]);
  expect(second.pageInfo.hasNextPage).toBe(false);
});

test("pages through items in date order with undated items last for an admin", async ({ env }) => {
  const { orm, admin, own, other, unassigned } = await exampleItems(env);
  const undated = await seedItem(orm, { reference: "A", date: null });
  const earlier = await seedItem(orm, { reference: "Z", date: "2026-12-03" });

  const first = await itemPage(admin.browser, { first: 3 });
  expect(first.edges.map(({ node }) => node.id)).toEqual([earlier, unassigned, other]);
  expect(first.pageInfo.hasNextPage).toBe(true);
  const second = await itemPage(admin.browser, { first: 3, after: first.pageInfo.endCursor });
  expect(second.edges.map(({ node }) => node.id)).toEqual([own, undated]);
  expect(second.pageInfo.hasNextPage).toBe(false);
});

test("lists only items assigned to the signed-in employee for isMe", async ({ env }) => {
  const { sam, own } = await exampleItems(env);

  const response = await sam.browser.graphql(`{
    records(recordType: "acme.example.Item", filter: [{field: "assignee", isMe: true}]) { edges { node { id } } }
  }`);

  expect(await response.json()).toEqual({ data: { records: { edges: [{ node: { id: own } }] } } });
});

test("lists items whose status is not any of the excluded values", async ({ env }) => {
  const { admin, own } = await exampleItems(env);

  const response = await admin.browser.graphql(`{
    records(recordType: "acme.example.Item", filter: [{field: "status", notInJson: ["planned"]}]) { edges { node { id } } }
  }`);

  expect(await response.json()).toEqual({
    data: { records: { edges: [{ node: { id: own } }] } },
  });
});

test("includes items without a date when excluding dates with notInJson", async ({ env }) => {
  const { orm, admin } = await exampleItems(env);
  const otherDate = await seedItem(orm, { reference: "A", date: "2026-12-05" });
  const undated = await seedItem(orm, { reference: "B", date: null });

  const response = await admin.browser.graphql(`{
    records(recordType: "acme.example.Item", filter: [{field: "date", notInJson: ["2026-12-04"]}]) { edges { node { id } } }
  }`);

  expect(await response.json()).toEqual({
    data: {
      records: {
        edges: [{ node: { id: otherDate } }, { node: { id: undated } }],
      },
    },
  });
});

test("accepts a single status as a membership list", async ({ env }) => {
  const { admin, other, unassigned } = await exampleItems(env);

  const response = await admin.browser.graphql(`{
    records(recordType: "acme.example.Item", filter: [{field: "status", inJson: "planned"}]) { edges { node { id } } }
  }`);

  expect(await response.json()).toEqual({
    data: { records: { edges: [{ node: { id: unassigned } }, { node: { id: other } }] } },
  });
});

test("lists items whose title contains the search text", async ({ env }) => {
  const { admin, other } = await exampleItems(env);

  const response = await admin.browser.graphql(`{
    records(recordType: "acme.example.Item", titleContains: "i-2") { edges { node { id } } }
  }`);

  expect(await response.json()).toEqual({
    data: { records: { edges: [{ node: { id: other } }] } },
  });
});

test("searches item titles and searchable notes for every word", async ({ env }) => {
  const { orm, admin } = await exampleItems(env);
  const match = await seedItem(orm, {
    reference: "Hotfix queue",
    notes: "Dynamic module loading",
  });
  await seedItem(orm, { reference: "Hotfix queue", notes: "Static module loading" });

  const unsearched = await admin.browser.graphql(`{
    records(recordType: "acme.example.Item") { totalCount }
  }`);
  const response = await admin.browser.graphql(`{
    records(recordType: "acme.example.Item", search: "dynamic hotfix") {
      edges { node { id } }
      totalCount
    }
  }`);

  expect(await unsearched.json()).toEqual({
    data: { records: { totalCount: 5 } },
  });
  expect(await response.json()).toEqual({
    data: { records: { edges: [{ node: { id: match } }], totalCount: 1 } },
  });
});

test("combines a search with a filter and a title search", async ({ env }) => {
  const { orm, admin } = await exampleItems(env);
  const match = await seedItem(orm, {
    reference: "I-4",
    status: "planned",
    notes: "urgent",
  });
  await seedItem(orm, { reference: "I-5", status: "active", notes: "urgent" });
  await seedItem(orm, { reference: "Extra", status: "planned", notes: "urgent" });

  const response = await admin.browser.graphql(`{
    records(
      recordType: "acme.example.Item",
      filter: [{field: "status", equalsJson: "planned"}],
      titleContains: "i-",
      search: "urgent"
    ) { edges { node { id } } }
  }`);

  expect(await response.json()).toEqual({
    data: { records: { edges: [{ node: { id: match } }] } },
  });
});

test("refuses an eleven-word record search", async ({ env }) => {
  const { admin } = await exampleItems(env);
  const search = Array<string>(11).fill("word").join(" ");

  const response = await admin.browser.graphql(
    `query($search: String) {
      records(recordType: "acme.example.Item", search: $search) { edges { node { id } } }
    }`,
    { search },
  );

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [
      {
        extensions: {
          code: "INVALID_INPUT",
          fieldErrors: [{ field: "search", code: "invalid" }],
        },
      },
    ],
  });
});

test("marks only the notes field searchable on an item", async ({ env }) => {
  const { admin } = await exampleItems(env);

  const response = await admin.browser.graphql(`{
    recordTypes { recordType fields { name searchable } }
  }`);
  const body = (await response.json()) as {
    data: {
      recordTypes: {
        recordType: string;
        fields: { name: string; searchable: boolean }[];
      }[];
    };
  };
  const item = body.data.recordTypes.find(({ recordType }) => recordType === "acme.example.Item")!;

  expect(item.fields.find(({ name }) => name === "notes")?.searchable).toBe(true);
  expect(
    item.fields.filter(({ name }) => name !== "notes").every(({ searchable }) => !searchable),
  ).toBe(true);
});

test("refuses an employee searching a record type they cannot read", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");

  const response = await sam.browser.graphql(`{
    records(recordType: "acme.example.Asset", search: "asset") { edges { node { id } } }
  }`);

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
});

test.for([
  {
    arg: 'filter: [{field: "unknown", isEmpty: true}]',
    field: "filter.unknown",
    code: "not_filterable",
  },
  { arg: 'order: {field: "status", direction: ASC}', field: "order.status", code: "not_sortable" },
])("names $field when the requested field is refused", async ({ arg, field, code }, { env }) => {
  const { admin } = await exampleItems(env);

  const response = await admin.browser.graphql(
    `{ records(recordType: "acme.example.Item", ${arg}) { edges { node { id } } } }`,
  );

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [
      {
        extensions: { code: "INVALID_INPUT", fieldErrors: [{ field, code }] },
      },
    ],
  });
});

test.for([
  {
    name: "more than 100 values",
    filter: [{ field: "status", notInJson: Array<string>(101).fill("planned") }],
    field: "filter.status",
  },
  {
    name: "an unknown choice option",
    filter: [{ field: "status", notInJson: ["late"] }],
    field: "filter.status",
  },
  {
    name: "a malformed link id",
    filter: [{ field: "asset", notInJson: ["truck-1"] }],
    field: "filter.asset",
  },
  {
    name: "notInJson and inJson",
    filter: [{ field: "status", notInJson: ["planned"], inJson: ["planned"] }],
    field: "filter.status",
  },
  {
    name: "notInJson and equalsJson",
    filter: [{ field: "status", notInJson: ["planned"], equalsJson: "planned" }],
    field: "filter.status",
  },
  {
    name: "notInJson and contains",
    filter: [{ field: "reference", notInJson: ["I"], contains: "I" }],
    field: "filter.reference",
  },
])("refuses a record filter with $name", async ({ filter, field }, { env }) => {
  const { admin } = await exampleItems(env);

  const response = await admin.browser.graphql(
    `query($filter: [RecordFieldFilter!]) {
      records(recordType: "acme.example.Item", filter: $filter) { edges { node { id } } }
    }`,
    { filter },
  );

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [
      {
        extensions: { code: "INVALID_INPUT", fieldErrors: [{ field, code: "invalid" }] },
      },
    ],
  });
});

test("allows twenty records selections and refuses the twenty-first", async ({ env }) => {
  const { admin, unassigned } = await exampleItems(env);
  const aliases = Array.from({ length: 20 }, (_, i) => `items${i + 1}`);
  const page = { edges: [{ node: { id: unassigned } }] };
  const expected = Object.fromEntries(aliases.map((alias) => [alias, page]));

  const allowed = await admin.browser.graphql(aliasedItems(aliases));
  expect(await allowed.json()).toEqual({ data: expected });

  const overLimit = await admin.browser.graphql(aliasedItems([...aliases, "items21"]));
  const body = (await overLimit.json()) as { data: unknown; errors?: { extensions: unknown }[] };
  expect(body.data).toBeNull();
  expect(body.errors?.map((error) => error.extensions)).toContainEqual(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "records", code: "too_many" }],
    }),
  );
});

test.for([
  'recordGroups(recordType: "acme.example.Item", field: "assignee") { count }',
  'pageListViews(path: "/all-items")',
  'recordsInView(path: "/all-items", name: "All items") { totalCount }',
])("counts %s against the same twenty selections", async (selection, { env }) => {
  const { admin } = await exampleItems(env);
  const aliases = Array.from({ length: 20 }, (_, i) => `items${i + 1}`);

  const overLimit = await admin.browser.graphql(
    aliasedItems(aliases).replace(/ }$/, `\n${selection} }`),
  );
  const body = (await overLimit.json()) as { data: unknown; errors?: { extensions: unknown }[] };
  expect(body.data).toBeNull();
  expect(body.errors?.map((error) => error.extensions)).toContainEqual(
    expect.objectContaining({ fieldErrors: [{ field: "records", code: "too_many" }] }),
  );
});

function aliasedItems(aliases: string[]) {
  return `{ ${aliases
    .map(
      (alias) =>
        `${alias}: records(recordType: "acme.example.Item", first: 1) { edges { node { id } } }`,
    )
    .join("\n")} }`;
}

async function itemPage(browser: Browser, variables: Record<string, unknown>) {
  const response = await browser.graphql(
    `query($first: Int!, $after: String, $filter: [RecordFieldFilter!]) {
    records(recordType: "acme.example.Item", order: {field: "date", direction: ASC}, first: $first, after: $after, filter: $filter) {
      edges { node { id } } pageInfo { endCursor hasNextPage }
    }
  }`,
    variables,
  );
  const body = (await response.json()) as {
    data: {
      records: {
        edges: { node: { id: string } }[];
        pageInfo: { endCursor: string | null; hasNextPage: boolean };
      };
    };
  };
  expect(body).not.toHaveProperty("errors");
  return body.data.records;
}
