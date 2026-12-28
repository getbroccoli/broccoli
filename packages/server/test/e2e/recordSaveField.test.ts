import type { OptionalModule } from "@getbroccoli/api";
import { parseUuid } from "@getbroccoli/sdk";
import { anyOf, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import { listRecords, type FieldDescription } from "@getbroccoli/sdk/records";

import { databaseFor, expect, test, TestEnv } from "#test/support";

test("records.saveField returns the module record saved from raw JSON values", async () => {
  const env = await TestEnv.start({ modules: [depot] });
  try {
    const { browser } = await env.signInAsOwner();
    const orm = databaseFor(env);
    await orm.execute(CREATE_VISITS);
    const [visit] = await orm
      .insert(visits)
      .values({ title: "First visit", notes: "Bring a pass" })
      .returning();
    const record = { recordType: "acme.depot.Visit", id: visit!.id };
    const saveField = (field: string, valueJson: string | null) =>
      browser.graphql(
        `mutation($input: RecordSaveFieldInput!) {
          records { saveField(input: $input) { record { recordType id valuesJson } error { __typename } } }
        }`,
        { input: { recordType: record.recordType, recordId: record.id, field, valueJson } },
      );

    const title = await saveField("title", "New title");
    const notes = await saveField("notes", null);

    expect.soft(await title.json()).toEqual({
      data: {
        records: {
          saveField: {
            record: { ...record, valuesJson: { title: "New title", notes: "Bring a pass" } },
            error: null,
          },
        },
      },
    });
    expect.soft(await notes.json()).toEqual({
      data: {
        records: {
          saveField: {
            record: { ...record, valuesJson: { title: "New title", notes: null } },
            error: null,
          },
        },
      },
    });
  } finally {
    await env.stop();
  }
});

test("records.create returns the new module record, or the field it refuses", async () => {
  const env = await TestEnv.start({ modules: [depot] });
  try {
    const { browser } = await env.signInAsOwner();
    await databaseFor(env).execute(CREATE_VISITS);
    const create = async (valuesJson: Record<string, unknown>) => {
      const response = await browser.graphql(
        `mutation($input: RecordCreateInput!) {
          records { create(input: $input) {
            record { recordType title valuesJson }
            error { __typename ... on InvalidInputError { fields { field code } } }
          } }
        }`,
        { input: { recordType: "acme.depot.Visit", valuesJson } },
      );
      return ((await response.json()) as { data: { records: { create: unknown } } }).data.records;
    };

    expect.soft(await create({ title: "First visit", notes: "" })).toEqual({
      create: {
        record: {
          recordType: "acme.depot.Visit",
          title: "First visit",
          valuesJson: { title: "First visit", notes: null },
        },
        error: null,
      },
    });
    expect.soft(await create({ title: "" })).toEqual({
      create: {
        record: null,
        error: {
          __typename: "InvalidInputError",
          fields: [{ field: "title", code: "required" }],
        },
      },
    });
  } finally {
    await env.stop();
  }
});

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

const visits = pgTable("test_visits", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  title: text().notNull(),
  notes: text(),
});
const CREATE_VISITS = sql`
  create table test_visits (id uuid primary key default uuidv7(), title text not null, notes text)
`;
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
              ctx.user?.isOwner ? new Set((await read(ids)).map(({ id }) => id)) : new Set(),
            editableFields: ["title", "notes"],
            create: { fields: ["title", "notes"] },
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
