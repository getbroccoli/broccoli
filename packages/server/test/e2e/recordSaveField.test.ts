import type { OptionalModule } from "@getbroccoli/api";
import { parseUuid } from "@getbroccoli/sdk";
import { anyOf, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import { listRecords, type FieldDescription } from "@getbroccoli/sdk/records";

import { databaseFor, expect, test, TestEnv } from "#test/support";

test("records.saveField returns the updated module record", async () => {
  const env = await TestEnv.start({ modules: [depot] });
  try {
    const { browser } = await env.signInAsOwner();
    const orm = databaseFor(env);
    await orm.execute(sql`
      create table test_visits (id uuid primary key default uuidv7(), title text not null)
    `);
    const [visit] = await orm.insert(visits).values({ title: "First visit" }).returning();

    const response = await browser.graphql(
      `mutation($input: RecordSaveFieldInput!) {
        records { saveField(input: $input) { record { id valuesJson } error { __typename } } }
      }`,
      {
        input: {
          recordType: "acme.depot.Visit",
          recordId: visit!.id,
          field: "title",
          valueJson: JSON.stringify("Return visit"),
        },
      },
    );

    expect(await response.json()).toEqual({
      data: {
        records: {
          saveField: {
            record: { id: visit!.id, valuesJson: { title: "Return visit" } },
            error: null,
          },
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
});
const storage = { table: visits, id: visits.id, columns: { title: visits.title } };
const fields: FieldDescription[] = [{ name: "title", label: "Title", kind: "text" }];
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
            editableFields: ["title"],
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

function toRecord({ id, title }: typeof visits.$inferSelect) {
  return { id, title, values: { title } };
}
