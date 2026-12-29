import type { Orm } from "@getbroccoli/sdk/db";
import { boolean, jsonb, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import {
  countRecords,
  listRecords,
  type FieldDescription,
  type RecordCountArgs,
  type RecordListSource,
} from "@getbroccoli/sdk/records";
import { queryCounter } from "@getbroccoli/sdk/testing";

import { expect, ITEM_TYPE, signedIn, SYSTEM, test } from "#test/support";

test.for([
  ["no filter", {}, 4],
  ["a status filter", { filter: [{ field: "status", equals: "planned" }] }, 2],
  ["a title search", { titleContains: "alpha" }, 2],
  ["a done filter", { filter: [{ field: "done", equals: true }] }, 2],
  [
    "a filter and title search",
    { filter: [{ field: "done", equals: true }], titleContains: "alpha" },
    1,
  ],
] as const)("counts items for %s equal to the list total", async ([, args, expected], { orm }) => {
  const source = await itemSource(orm);
  await orm.insert(items).values([
    { title: "Alpha", status: "planned", done: false },
    { title: "Beta", status: "active", done: true },
    { title: "Alphabet", status: "planned", done: true },
    { title: "Gamma", status: "active", done: false },
  ]);

  const page = await listRecords(SYSTEM, args, source);
  const count = await countRecords(SYSTEM, args, source);

  expect(page.edges).toHaveLength(expected);
  expect(count).toBe(page.edges.length);
});

test.for([
  { filter: { field: "team", equals: "red" }, expected: 1 },
  { filter: { field: "team", contains: "LU" }, expected: 1 },
  { filter: { field: "leased", equals: true }, expected: 1 },
  { filter: { field: "team", isEmpty: true }, expected: 1 },
] as const)(
  "counts items matching a custom field condition as the list counts them",
  async ({ filter, expected }, { orm }) => {
    const source = await itemSource(orm);
    await orm.insert(items).values([
      { title: "A", custom: { team: "red", leased: true } },
      { title: "B", custom: { team: "blue" } },
      { title: "C", custom: {} },
    ]);

    const args = { filter: [filter], customFields } satisfies RecordCountArgs;
    const page = await listRecords(SYSTEM, args, source);
    const count = await countRecords(SYSTEM, args, source);

    expect(page.edges).toHaveLength(expected);
    expect(count).toBe(page.edges.length);
  },
);

test("counts records whose labels match anyOf, none and alsoAnyOf as the list does", async ({
  orm,
}) => {
  const source = await itemSource(orm);
  const bug = await seedLabel(orm, "Bug");
  const urgent = await seedLabel(orm, "Urgent");
  await seedItem(orm, "Bugged", [bug]);
  await seedItem(orm, "Urgent one", [urgent]);
  await seedItem(orm, "Both", [bug, urgent]);
  await seedItem(orm, "Unlabelled", []);
  const labelArgs: RecordCountArgs[] = [
    { labels: { recordType: ITEM_TYPE, anyOf: [bug, urgent] } },
    { labels: { recordType: ITEM_TYPE, none: true } },
    { labels: { recordType: ITEM_TYPE, anyOf: [bug], alsoAnyOf: [[urgent]] } },
  ];
  const expected = [3, 1, 1];

  for (const [index, args] of labelArgs.entries()) {
    const page = await listRecords(SYSTEM, args, source);
    const count = await countRecords(SYSTEM, args, source);

    expect(page.edges).toHaveLength(expected[index]!);
    expect(count).toBe(page.edges.length);
  }
});

test("counts only the rows a scoped reader may read", async ({ orm, seed }) => {
  const source = await itemSource(orm);
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  await orm
    .insert(items)
    .values([
      { title: "Own", assignee: sam.id },
      { title: "Other", assignee: ben.id },
      { title: "Unassigned" },
    ]);
  const reader = signedIn(orm, {
    employeeId: sam.id,
    grants: [
      {
        key: "acme.example.item.read.self",
        object: "acme.example.item",
        actions: ["read"],
        scope: "self",
      },
    ],
  });

  const page = await listRecords(reader, {}, source);
  const count = await countRecords(reader, {}, source);

  expect(page.edges).toHaveLength(2);
  expect(count).toBe(page.edges.length);
  expect(await countRecords(SYSTEM, {}, source)).toBe(3);
});

test("counts more than a hundred rows without a cap", async ({ orm }) => {
  const source = await itemSource(orm);
  await orm
    .insert(items)
    .values(Array.from({ length: 120 }, (_, index) => ({ title: `Item ${index}` })));

  expect(await countRecords(SYSTEM, {}, source)).toBe(120);
});

test("counts zero, one and many rows with one query each", async ({ orm }) => {
  await createItemsTable(orm);
  const counter = queryCounter(orm);
  const source = sourceOn(counter.orm);

  const zero = await counter.count(() => countRecords(SYSTEM, {}, source));
  await orm.insert(items).values({ title: "One" });
  const one = await counter.count(() => countRecords(SYSTEM, {}, source));
  await orm
    .insert(items)
    .values(Array.from({ length: 100 }, (_, index) => ({ title: `Many ${index}` })));
  const many = await counter.count(() => countRecords(SYSTEM, {}, source));

  expect(zero).toEqual({ result: 0, queries: 1 });
  expect(one).toEqual({ result: 1, queries: 1 });
  expect(many).toEqual({ result: 101, queries: 1 });
});

const fields: FieldDescription[] = [
  {
    name: "status",
    label: "Status",
    kind: "choice",
    filterable: true,
    options: [
      { id: "planned", label: "Planned" },
      { id: "active", label: "Active" },
    ],
  },
  { name: "done", label: "Done", kind: "boolean", filterable: true },
  { name: "assignee", label: "Assignee", kind: "person", filterable: true },
];

const customFields: FieldDescription[] = [
  { name: "team", label: "Team", kind: "text", filterable: true },
  { name: "leased", label: "Leased", kind: "boolean", filterable: true },
];

const items = pgTable("test_count_items", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  title: text("title").notNull(),
  status: text("status"),
  assignee: uuid("assignee"),
  done: boolean("done"),
  custom: jsonb("custom").$type<Record<string, unknown>>(),
});

async function createItemsTable(orm: Orm) {
  await orm.execute(sql`
    create table test_count_items (
      id uuid primary key default uuidv7(), title text not null, status text, assignee uuid,
      done boolean, custom jsonb
    )
  `);
}

async function itemSource(orm: Orm) {
  await createItemsTable(orm);
  return sourceOn(orm);
}

function sourceOn(db: Orm) {
  return {
    db,
    table: items,
    id: items.id,
    title: items.title,
    scope: { object: "acme.example.item", subject: items.assignee },
    fields,
    columns: { status: items.status, assignee: items.assignee, done: items.done },
    customFields: items.custom,
    toRecord: ({ id, title, status, assignee, done }) => ({
      id,
      title,
      values: { status, assignee, done },
    }),
  } satisfies RecordListSource<typeof items>;
}

async function seedLabel(orm: Orm, name: string) {
  const { rows } = await orm.execute<{ id: string }>(sql`
    insert into labels (name, colour) values (${name}, 'grey') returning id
  `);
  return rows[0]!.id;
}

async function seedItem(orm: Orm, title: string, labelIds: readonly string[]) {
  const [item] = await orm.insert(items).values({ title }).returning({ id: items.id });
  for (const labelId of labelIds) {
    await orm.execute(sql`
      insert into record_labels (record_type, record_id, label_id)
      values (${ITEM_TYPE}, ${item!.id}, ${labelId})
    `);
  }
}
