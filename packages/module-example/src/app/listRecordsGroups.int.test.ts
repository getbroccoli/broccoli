import { boolean, jsonb, type Orm, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import { countRecordGroups, listRecords, type RecordListSource } from "@getbroccoli/sdk/records";

import { expect, SYSTEM, test } from "#test/support";

const samId = "00000000-0000-4000-8000-000000000001";

test.for([
  { field: "status", values: ["planned", "active", null] },
  { field: "assignee", values: [samId, null] },
  { field: "done", values: [true, false, null] },
])(
  "counts the records that listRecords returns for each $field value",
  async ({ field, values }, { orm }) => {
    const source = await itemSource(orm);
    await orm
      .insert(items)
      .values([
        { title: "A", status: "planned", assignee: samId, done: false },
        { title: "B", status: "active", assignee: samId, done: true },
        { title: "C" },
      ]);

    const groups = await countRecordGroups(SYSTEM, { field }, source);

    expect(groups.map(({ value }) => value)).toEqual(
      expect.arrayContaining<string | boolean | null>(values),
    );
    expect(groups).toHaveLength(values.length);
    for (const { value, count } of groups) {
      const condition = value === null ? { field, isEmpty: true } : { field, equals: value };
      const page = await listRecords(SYSTEM, { filter: [condition] }, source);
      expect(page.edges).toHaveLength(count);
    }
  },
);

test("counts all items without a status in one null group", async ({ orm }) => {
  const source = await itemSource(orm);
  await orm.insert(items).values([{ title: "A" }, { title: "B" }]);

  const groups = await countRecordGroups(SYSTEM, { field: "status" }, source);

  expect(groups).toEqual([{ value: null, count: 2 }]);
});

test("counts only items matching a filter on another field", async ({ orm }) => {
  const source = await itemSource(orm);
  await orm.insert(items).values([
    { title: "A", status: "planned", done: false },
    { title: "B", status: "planned", done: true },
    { title: "C", status: "active", done: true },
  ]);

  const groups = await countRecordGroups(
    SYSTEM,
    {
      field: "status",
      filter: [{ field: "done", equals: false }],
    },
    source,
  );

  expect(groups).toEqual([{ value: "planned", count: 1 }]);
});

test("counts only groups over items matching the search", async ({ orm }) => {
  const source = await itemSource(orm);
  await orm.insert(items).values([
    { title: "Alpha", notes: "Needle", status: "planned" },
    { title: "Needle title", status: "active" },
    { title: "Gamma", status: "done" },
  ]);

  const groups = await countRecordGroups(SYSTEM, { field: "status", search: "needle" }, source);

  expect(groups).toEqual(
    expect.arrayContaining([
      { value: "planned", count: 1 },
      { value: "active", count: 1 },
    ]),
  );
  expect(groups).toHaveLength(2);
});

test("counts all groups for a blank search", async ({ orm }) => {
  const source = await itemSource(orm);
  await orm.insert(items).values([
    { title: "Alpha", status: "planned" },
    { title: "Beta", status: "active" },
  ]);

  const groups = await countRecordGroups(SYSTEM, { field: "status", search: "   " }, source);

  expect(groups).toEqual(
    expect.arrayContaining([
      { value: "planned", count: 1 },
      { value: "active", count: 1 },
    ]),
  );
  expect(groups).toHaveLength(2);
});

test("counts the values of a custom field kept in JSON", async ({ orm }) => {
  const source = await itemSource(orm);
  await orm.insert(items).values([
    { title: "A", custom: { team: "red" } },
    { title: "B", custom: { team: "red" } },
    { title: "C", custom: {} },
  ]);
  const team = {
    name: "team",
    label: "Team",
    kind: "text",
    filterable: true,
    groupable: true,
  } as const;

  const groups = await countRecordGroups(SYSTEM, { field: "team", customFields: [team] }, source);

  expect(groups).toEqual(
    expect.arrayContaining([
      { value: "red", count: 2 },
      { value: null, count: 1 },
    ]),
  );
});

const items = pgTable("test_group_items", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  title: text("title").notNull(),
  notes: text("notes"),
  status: text("status"),
  assignee: uuid("assignee"),
  done: boolean("done"),
  custom: jsonb("custom").$type<Record<string, string>>(),
});

async function itemSource(orm: Orm) {
  await orm.execute(sql`
    create table test_group_items (
      id uuid primary key default uuidv7(), title text not null, notes text, status text,
      assignee uuid, done boolean, custom jsonb
    )
  `);
  return {
    db: orm,
    table: items,
    id: items.id,
    title: items.title,
    scope: { object: "acme.example.item" },
    fields: [
      {
        name: "status",
        label: "Status",
        kind: "choice",
        filterable: true,
        groupable: true,
        options: [
          { id: "planned", label: "Planned" },
          { id: "active", label: "Active" },
        ],
      },
      { name: "assignee", label: "Assignee", kind: "person", filterable: true, groupable: true },
      { name: "done", label: "Done", kind: "boolean", filterable: true, groupable: true },
      { name: "notes", label: "Notes", kind: "text", searchable: true },
    ],
    columns: {
      status: items.status,
      assignee: items.assignee,
      done: items.done,
      notes: items.notes,
    },
    customFields: items.custom,
    toRecord: ({ id, title, status, assignee, done, notes }) => ({
      id,
      title,
      values: { status, assignee, done, notes },
    }),
  } satisfies RecordListSource<typeof items>;
}
