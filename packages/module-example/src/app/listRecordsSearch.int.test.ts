import { jsonb, type Orm, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import {
  listRecords,
  type FieldDescription,
  type RecordListSource,
} from "@getbroccoli/sdk/records";

import { expect, SYSTEM, test } from "#test/support";

test.for([
  { kind: "text", row: { title: "Plain", summary: "Krypton", notes: "Plain", code: "Plain" } },
  { kind: "markdown", row: { title: "Plain", summary: "Plain", notes: "Krypton", code: "Plain" } },
])("searches a searchable $kind field", async ({ row }, { orm }) => {
  const source = await searchSource(orm);
  const match = await seedRow(orm, row);
  await seedRow(orm, { title: "Plain", summary: "Plain", notes: "Plain", code: "Plain" });

  const page = await listRecords(SYSTEM, { search: "krypton" }, source);

  expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
});

test("searches a searchable title field by its logical name without a column entry", async ({
  orm,
}) => {
  const source = await searchSource(orm);
  const withTitle = {
    ...source,
    titleField: "reference",
    fields: [
      { name: "reference", label: "Reference", kind: "text" as const, searchable: true },
      ...fields,
    ],
  };
  const match = await seedRow(orm, {
    title: "Krypton",
    summary: "Plain",
    notes: "Plain",
    code: "Plain",
  });
  await seedRow(orm, { title: "Plain", summary: "Plain", notes: "Plain", code: "Plain" });

  const page = await listRecords(SYSTEM, { search: "krypton" }, withTitle);

  expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
});

test("requires every search word across the title and searchable fields", async ({ orm }) => {
  const source = await searchSource(orm);
  const match = await seedRow(orm, {
    title: "Quarterly report",
    summary: "Revenue growth",
    notes: "Risk section",
    code: "Plain",
  });
  await seedRow(orm, {
    title: "Quarterly report",
    summary: "Revenue",
    notes: "Risk section",
    code: "Plain",
  });

  const firstOrder = await listRecords(SYSTEM, { search: "growth risk report" }, source);
  const anotherOrder = await listRecords(SYSTEM, { search: "report growth risk" }, source);

  expect(firstOrder.edges.map(({ node }) => node.id)).toEqual([match]);
  expect(anotherOrder.edges.map(({ node }) => node.id)).toEqual([match]);
});

test.for(["%", "_", "\\"])(
  "matches %s literally in a searchable markdown field",
  async (character, { orm }) => {
    const source = await searchSource(orm);
    const match = await seedRow(orm, {
      title: "Title",
      summary: "Summary",
      notes: `Notes ${character}`,
      code: "Code",
    });
    await seedRow(orm, { title: "Title", summary: "Summary", notes: "Notes", code: "Code" });

    const page = await listRecords(SYSTEM, { search: character }, source);

    expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
  },
);

test("searches neither an unmarked field nor a custom field", async ({ orm }) => {
  const source = await searchSource(orm);
  const match = await seedRow(orm, {
    title: "Needle in title",
    summary: "Plain",
    notes: "Plain",
    code: "Plain",
  });
  await seedRow(orm, {
    title: "Unmarked",
    summary: "Plain",
    notes: "Plain",
    code: "Needle",
  });
  await seedRow(orm, {
    title: "Custom",
    summary: "Plain",
    notes: "Plain",
    code: "Plain",
    custom: { "custom.tag": "Needle" },
  });
  const customFields = [
    { name: "custom.tag", label: "Tag", kind: "text", searchable: true },
  ] satisfies FieldDescription[];

  const page = await listRecords(SYSTEM, { search: "needle", customFields }, source);

  expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
});

test.for([
  { name: "absent", search: undefined },
  { name: "empty", search: "" },
  { name: "whitespace", search: " \t\n " },
])("lists every row for an $name search", async ({ search }, { orm }) => {
  const source = await searchSource(orm);
  const first = await seedRow(orm, { title: "A", summary: "One", notes: "Two", code: "Three" });
  const second = await seedRow(orm, { title: "B", summary: "One", notes: "Two", code: "Three" });

  const page = await listRecords(SYSTEM, { search }, source);

  expect(page.edges.map(({ node }) => node.id)).toEqual([first, second]);
});

test("refuses a searchable field without a column in the list source", async ({ orm }) => {
  const source = await searchSource(orm);
  const withMissing = {
    ...source,
    fields: [
      ...fields,
      { name: "missing", label: "Missing", kind: "text" as const, searchable: true },
    ],
  };

  await expect(listRecords(SYSTEM, { search: "needle" }, withMissing)).rejects.toThrow(
    "Searchable field missing has no column in the list source.",
  );
});

const fields = [
  { name: "summary", label: "Summary", kind: "text", searchable: true },
  { name: "notes", label: "Notes", kind: "markdown", searchable: true },
  { name: "code", label: "Code", kind: "text" },
] satisfies FieldDescription[];

const rows = pgTable("test_search_rows", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  title: text("display_reference").notNull(),
  summary: text("summary"),
  notes: text("notes"),
  code: text("code"),
  custom: jsonb("custom").$type<Record<string, string>>(),
});

async function searchSource(orm: Orm) {
  await orm.execute(sql`
    create table test_search_rows (
      id uuid primary key default uuidv7(),
      display_reference text not null,
      summary text,
      notes text,
      code text,
      custom jsonb
    )
  `);
  return {
    db: orm,
    table: rows,
    id: rows.id,
    title: rows.title,
    scope: { object: "acme.example.item" },
    fields,
    columns: { summary: rows.summary, notes: rows.notes, code: rows.code },
    customFields: rows.custom,
    toRecord: ({ id, title, summary, notes, code }) => ({
      id,
      title,
      values: { summary, notes, code },
    }),
  } satisfies RecordListSource<typeof rows>;
}

async function seedRow(orm: Orm, row: typeof rows.$inferInsert) {
  const [inserted] = await orm.insert(rows).values(row).returning({ id: rows.id });
  return inserted!.id;
}
