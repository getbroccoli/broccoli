import type { CustomFieldValues } from "@getbroccoli/sdk/customFields";
import { jsonb, type Orm, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import {
  listRecords,
  type FieldDescription,
  type RecordListArgs,
  type RecordListSource,
} from "@getbroccoli/sdk/records";

import { expect, SYSTEM, test } from "#test/support";

test.for([
  { direction: "ASC", expected: ["C", "A", "B"] },
  { direction: "DESC", expected: ["A", "C", "B"] },
] as const)(
  "pages one by one through a $direction date custom field order with empty values last",
  async ({ direction, expected }, { orm }) => {
    const source = await customSource(orm);
    await orm.insert(assets).values([
      { name: "A", fields: { "custom.warrantyEnd": "2027-03-01" } },
      { name: "B", fields: {} },
      { name: "C", fields: { "custom.warrantyEnd": "2026-06-30" } },
    ]);

    const titles = await titlesPageByPage(source, {
      order: { field: "custom.warrantyEnd", direction },
    });

    expect(titles).toEqual(expected);
  },
);

test.for([
  { direction: "ASC", expected: ["B", "C", "A", "D"] },
  { direction: "DESC", expected: ["A", "C", "B", "D"] },
] as const)(
  "pages one by one through a $direction choice custom field order by option order with empty values last",
  async ({ direction, expected }, { orm }) => {
    const source = await customSource(orm);
    await orm.insert(assets).values([
      { name: "A", fields: { "custom.priority": "low" } },
      { name: "B", fields: { "custom.priority": "high" } },
      { name: "C", fields: { "custom.priority": "medium" } },
      { name: "D", fields: {} },
    ]);

    const titles = await titlesPageByPage(source, {
      order: { field: "custom.priority", direction },
    });

    expect(titles).toEqual(expected);
  },
);

test("sorts a choice custom field in the order its description lists the options", async ({
  orm,
}) => {
  const source = await customSource(orm);
  await orm.insert(assets).values([
    { name: "A", fields: { "custom.priority": "low" } },
    { name: "B", fields: { "custom.priority": "high" } },
    { name: "C", fields: { "custom.priority": "medium" } },
  ]);
  const reordered = customFields.map((field) =>
    field.name === "custom.priority" ? { ...field, options: field.options!.toReversed() } : field,
  );

  const titles = await titlesPageByPage(source, {
    order: { field: "custom.priority", direction: "ASC" },
    customFields: reordered,
  });

  expect(titles).toEqual(["A", "C", "B"]);
});

test("pages one by one through a text custom field order ignoring case with empty values last", async ({
  orm,
}) => {
  const source = await customSource(orm);
  await orm.insert(assets).values([
    { name: "A", fields: { "custom.model": "Banana" } },
    { name: "B", fields: { "custom.model": "apple" } },
    { name: "C", fields: { "custom.model": "cherry" } },
    { name: "D", fields: {} },
  ]);

  const titles = await titlesPageByPage(source, {
    order: { field: "custom.model", direction: "ASC" },
  });

  expect(titles).toEqual(["B", "A", "C", "D"]);
});

test.for([
  {
    name: "filters by a choice custom field equal to an option",
    filter: { field: "custom.size", equals: "m" },
    expected: ["A"],
  },
  {
    name: "filters by a date custom field between two days",
    filter: { field: "custom.warrantyEnd", from: "2026-01-01", to: "2026-12-31" },
    expected: ["C"],
  },
  {
    name: "filters by an empty custom field",
    filter: { field: "custom.warrantyEnd", isEmpty: true },
    expected: ["B"],
  },
  {
    name: "filters by a boolean custom field equal to true",
    filter: { field: "custom.leased", equals: true },
    expected: ["A"],
  },
] as const)("$name", async ({ filter, expected }, { orm }) => {
  const source = await customSource(orm);
  await orm.insert(assets).values([
    {
      name: "A",
      fields: { "custom.warrantyEnd": "2027-03-01", "custom.size": "m", "custom.leased": true },
    },
    { name: "B", fields: {} },
    {
      name: "C",
      fields: { "custom.warrantyEnd": "2026-06-30", "custom.size": "s", "custom.leased": false },
    },
  ]);

  const page = await listRecords(SYSTEM, { filter: [filter], customFields }, source);

  expect(page.edges.map(({ node }) => node.title)).toEqual(expected);
});

test("pages in exact order by a number custom field past 2^53", async ({ orm }) => {
  const source = await customSource(orm);
  // Both counts round to the same JavaScript number. Their exact order is the reverse of their titles.
  await orm.execute(sql`
    insert into test_custom_assets (name, fields) values
      ('A', '{"custom.count": 9007199254740993}'),
      ('B', '{"custom.count": 9007199254740992}')
  `);

  const titles = await titlesPageByPage(source, {
    order: { field: "custom.count", direction: "ASC" },
  });

  expect(titles).toEqual(["B", "A"]);
});

test("refuses sorting by a custom field when the source has no custom column", async ({ orm }) => {
  const source = { ...(await customSource(orm)), customFields: undefined };

  // listRecords checks the order before it returns its promise: a refusal there is thrown, not rejected.
  await expect(async () =>
    listRecords(
      SYSTEM,
      { order: { field: "custom.warrantyEnd", direction: "ASC" }, customFields },
      source,
    ),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "order.custom.warrantyEnd", code: "not_sortable" }],
  });
});

test("refuses filtering by a custom field when the source has no custom column", async ({
  orm,
}) => {
  const source = { ...(await customSource(orm)), customFields: undefined };

  await expect(async () =>
    listRecords(
      SYSTEM,
      { filter: [{ field: "custom.warrantyEnd", isEmpty: true }], customFields },
      source,
    ),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "filter.custom.warrantyEnd", code: "not_filterable" }],
  });
});

test("never searches a custom field's text value", async ({ orm }) => {
  const source = await customSource(orm);
  await orm.insert(assets).values([
    { name: "Ordinary title", fields: { "custom.model": "Needle" } },
    { name: "Needle in title", fields: { "custom.model": "Plain" } },
  ]);
  const searchableCustomFields = customFields.map((field) =>
    field.name === "custom.model" ? { ...field, searchable: true } : field,
  );

  const page = await listRecords(
    SYSTEM,
    { search: "needle", customFields: searchableCustomFields },
    source,
  );

  expect(page.edges.map(({ node }) => node.title)).toEqual(["Needle in title"]);
});

const fields: FieldDescription[] = [{ name: "name", label: "Name", kind: "text" }];

const customFields: FieldDescription[] = [
  {
    name: "custom.warrantyEnd",
    label: "Warranty end",
    kind: "date",
    filterable: true,
    sortable: true,
  },
  {
    name: "custom.size",
    label: "Size",
    kind: "choice",
    options: [
      { id: "s", label: "S" },
      { id: "m", label: "M" },
    ],
    filterable: true,
    sortable: true,
  },
  {
    name: "custom.priority",
    label: "Priority",
    kind: "choice",
    options: [
      { id: "high", label: "High" },
      { id: "medium", label: "Medium" },
      { id: "low", label: "Low" },
    ],
    filterable: true,
    sortable: true,
  },
  { name: "custom.model", label: "Model", kind: "text", filterable: true, sortable: true },
  { name: "custom.leased", label: "Leased", kind: "boolean", filterable: true, sortable: true },
  { name: "custom.count", label: "Count", kind: "number", filterable: true, sortable: true },
];

const assets = pgTable("test_custom_assets", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  name: text("name").notNull(),
  fields: jsonb("fields").$type<CustomFieldValues>().notNull().default({}),
});

async function customSource(orm: Orm) {
  await orm.execute(sql`
    create table test_custom_assets (
      id uuid primary key default uuidv7(),
      name text not null,
      fields jsonb not null default '{}'::jsonb
    )
  `);
  return {
    db: orm,
    table: assets,
    id: assets.id,
    title: assets.name,
    scope: { object: "acme.example.asset" },
    fields,
    columns: { name: assets.name },
    customFields: assets.fields,
    // As a module's own records: they never carry custom values, so cursors cannot read them there.
    toRecord: ({ id, name }) => ({ id, title: name, values: { name } }),
  } satisfies RecordListSource<typeof assets>;
}

/** Every title the list gives, one record per page, following each page's end cursor; at most 10 pages, so a repeating cursor ends. */
async function titlesPageByPage(
  source: RecordListSource<typeof assets>,
  args: RecordListArgs,
): Promise<string[]> {
  const titles: string[] = [];
  let after: string | undefined;
  for (let pages = 0; pages < 10; pages++) {
    const page = await listRecords(SYSTEM, { customFields, ...args, first: 1, after }, source);
    titles.push(...page.edges.map(({ node }) => node.title));
    if (!page.pageInfo.hasNextPage) break;
    after = page.pageInfo.endCursor ?? undefined;
  }
  return titles;
}
