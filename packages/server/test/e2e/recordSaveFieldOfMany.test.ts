import type { OptionalModule } from "@getbroccoli/api";
import { parseUuid } from "@getbroccoli/sdk";
import { anyOf, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import { listRecords, type FieldDescription } from "@getbroccoli/sdk/records";

import { databaseFor, expect, test, TestEnv, type Browser } from "#test/support";

test("records.saveFieldOfMany saves each record the caller may change, names the rest in refusedIds and returns the values before", async () => {
  const env = await TestEnv.start({ modules: [depot] });
  try {
    const { browser } = await env.signInAsOwner();
    const orm = databaseFor(env);
    await orm.execute(sql`
      create table test_bulk_visits (id uuid primary key default uuidv7(), title text not null, notes text)
    `);
    const [first, second, locked] = await orm
      .insert(visits)
      .values([
        { title: "First visit", notes: "A" },
        { title: "Second visit", notes: "B" },
        { title: "Locked visit", notes: "C" },
      ])
      .returning();

    const response = await saveFieldOfMany(
      browser,
      [first!, locked!, second!].map(({ id }) => ({ recordId: id, valueJson: "Done" })),
    );

    expect(await response.json()).toEqual({
      data: {
        records: {
          saveFieldOfMany: {
            saved: [
              { recordId: first!.id, valueJson: "A" },
              { recordId: second!.id, valueJson: "B" },
            ],
            refusedIds: [locked!.id],
            error: null,
          },
        },
      },
    });
    expect(
      await orm.select({ id: visits.id, notes: visits.notes }).from(visits).orderBy(visits.title),
    ).toEqual([
      { id: first!.id, notes: "Done" },
      { id: locked!.id, notes: "C" },
      { id: second!.id, notes: "Done" },
    ]);
  } finally {
    await env.stop();
  }
});

test("records.saveFieldOfMany refuses more than 500 records and saves none", async () => {
  const env = await TestEnv.start({ modules: [depot] });
  try {
    const { browser } = await env.signInAsOwner();
    const orm = databaseFor(env);
    await orm.execute(sql`
      create table test_bulk_visits (id uuid primary key default uuidv7(), title text not null, notes text)
    `);
    const [visit] = await orm
      .insert(visits)
      .values({ title: "First visit", notes: "A" })
      .returning();

    const response = await saveFieldOfMany(
      browser,
      Array.from({ length: 501 }, () => ({ recordId: visit!.id, valueJson: "Done" })),
    );

    expect(await response.json()).toEqual({
      data: {
        records: {
          saveFieldOfMany: expect.objectContaining({
            error: {
              __typename: "InvalidInputError",
              fields: [{ field: "values", code: "too_many" }],
            },
          }),
        },
      },
    });
    expect(await orm.select({ notes: visits.notes }).from(visits)).toEqual([{ notes: "A" }]);
  } finally {
    await env.stop();
  }
});

function saveFieldOfMany(browser: Browser, values: { recordId: string; valueJson: string }[]) {
  return browser.graphql(
    `mutation($input: RecordSaveFieldOfManyInput!) {
      records {
        saveFieldOfMany(input: $input) {
          saved { recordId valueJson }
          refusedIds
          error { __typename ... on InvalidInputError { fields { field code } } }
        }
      }
    }`,
    { input: { recordType: "acme.depot.Visit", field: "notes", values } },
  );
}

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    "acme.depot.Visit": true;
  }
}

declare module "@getbroccoli/sdk/security" {
  interface PermissionObjects {
    "acme.depot.visit": true;
  }
}

const visits = pgTable("test_bulk_visits", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  title: text().notNull(),
  notes: text(),
});
const storage = {
  table: visits,
  id: visits.id,
  columns: { title: visits.title, notes: visits.notes },
};
const fields: FieldDescription[] = [
  { name: "title", label: "Title", kind: "text" },
  { name: "notes", label: "Notes", kind: "text" },
];
const depot: OptionalModule = {
  definition: {
    id: "acme.depot",
    version: "1.0.0",
    sdkRange: SDK_VERSION,
    dependsOn: [],
    create: ({ orm }) => {
      const read = async (ids: readonly string[]) =>
        (await orm.select().from(visits).where(anyOf(visits.id, ids))).map(toRecord);
      return {
        name: "acme.depot",
        recordTypes: {
          "acme.depot.Visit": {
            graphqlType: "RecordRow",
            canonicalId: parseUuid,
            loadRecords: async (ids) => new Map((await read(ids)).map((row) => [row.id, row])),
            readableIds: async (_ctx, ids) => new Set((await read(ids)).map(({ id }) => id)),
            editableIds: async (ctx, ids) =>
              ctx.user?.isOwner
                ? new Set(
                    (await read(ids))
                      .filter(({ title }) => !title.startsWith("Locked"))
                      .map(({ id }) => id),
                  )
                : new Set(),
            editableFields: ["title", "notes"],
            port: {
              label: "Visit",
              labelPlural: "Visits",
              object: "acme.depot.visit",
              title: "title",
              fields,
              storage,
              list: (ctx, args) =>
                listRecords(ctx, args, {
                  ...storage,
                  db: orm,
                  title: visits.title,
                  scope: { object: "acme.depot.visit" },
                  fields,
                  toRecord,
                }),
              read: async (_ctx, ids) => new Map((await read(ids)).map((row) => [row.id, row])),
            },
          },
        },
      };
    },
  },
};

function toRecord({ id, title, notes }: typeof visits.$inferSelect) {
  return { id, title, values: { title, notes } };
}
