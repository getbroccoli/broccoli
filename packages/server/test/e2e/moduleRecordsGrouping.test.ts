import { seedItem } from "@getbroccoli/module-example/testing";

import { type Browser, exampleItems, expect, exampleTest as test } from "#test/support";

test("counts items by status in option order", async ({ env }) => {
  const { orm, admin } = await exampleItems(env);
  await seedItem(orm, { reference: "I-4", status: "done" });

  const result = await itemGroups(admin.browser, { field: "status" });

  expect(result).toEqual({
    data: {
      recordGroups: [
        { valueJson: "planned", label: null, count: 2 },
        { valueJson: "active", label: null, count: 1 },
        { valueJson: "done", label: null, count: 1 },
      ],
    },
  });
});

test("orders assignees by display name with unassigned items last", async ({ env }) => {
  const { admin, sam } = await exampleItems(env);

  const result = await itemGroups(admin.browser, { field: "assignee" });

  expect(result).toEqual({
    data: {
      recordGroups: [
        { valueJson: admin.id, label: "Ben Okafor", count: 1 },
        { valueJson: sam.id, label: "Sam 1", count: 1 },
        { valueJson: null, label: null, count: 1 },
      ],
    },
  });
});

test("counts only items matching both the field filter and the title search", async ({ env }) => {
  const { orm, admin } = await exampleItems(env);
  await seedItem(orm, { reference: "Spare", status: "planned" });

  const result = await itemGroups(admin.browser, {
    field: "status",
    filter: [{ field: "status", equalsJson: "planned" }],
    titleContains: "I-",
  });

  expect(result).toEqual({
    data: { recordGroups: [{ valueJson: "planned", label: null, count: 2 }] },
  });
});

test("counts only assigned-to-self and unassigned items for an employee", async ({ env }) => {
  const { sam } = await exampleItems(env);

  const result = await itemGroups(sam.browser, { field: "status" });

  expect(result).toEqual({
    data: {
      recordGroups: [
        { valueJson: "planned", label: null, count: 1 },
        { valueJson: "active", label: null, count: 1 },
      ],
    },
  });
});

test("counts only items matching the search", async ({ env }) => {
  const { orm, admin } = await exampleItems(env);
  await seedItem(orm, { reference: "I-4", status: "planned", notes: "Needle" });
  await seedItem(orm, { reference: "I-5", status: "active", notes: "needle" });

  const result = await itemGroups(admin.browser, { field: "status", search: "NEEDLE" });

  expect(result).toEqual({
    data: {
      recordGroups: [
        { valueJson: "planned", label: null, count: 1 },
        { valueJson: "active", label: null, count: 1 },
      ],
    },
  });
});

test.for([
  { name: "eleven words", search: Array<string>(11).fill("word").join(" ") },
  { name: "more than 1000 characters", search: "a".repeat(1001) },
  { name: "NUL", search: "a\u0000b" },
])("refuses $name in a group search", async ({ search }, { env }) => {
  const { admin } = await exampleItems(env);

  const result = await itemGroups(admin.browser, { field: "status", search });

  expect(result).toMatchObject({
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

test("returns not_groupable for the reference field", async ({ env }) => {
  const { admin } = await exampleItems(env);

  const result = await itemGroups(admin.browser, { field: "reference" });

  expect(result).toMatchObject({
    data: null,
    errors: [
      {
        extensions: {
          code: "INVALID_INPUT",
          fieldErrors: [{ field: "field", code: "not_groupable" }],
        },
      },
    ],
  });
});

async function itemGroups(browser: Browser, variables: Record<string, unknown>) {
  const response = await browser.graphql(
    `
    query ItemGroups(
      $field: String!
      $filter: [RecordFieldFilter!]
      $titleContains: String
      $search: String
    ) {
      recordGroups(
        recordType: "acme.example.Item",
        field: $field,
        filter: $filter,
        titleContains: $titleContains,
        search: $search
      ) {
        valueJson label count
      }
    }
  `,
    variables,
  );
  return response.json();
}
