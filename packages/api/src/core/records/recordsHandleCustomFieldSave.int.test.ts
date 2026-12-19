import { anyOf, jsonb, type Orm, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import type {
  FieldDescription,
  RecordFieldSave,
  RecordFieldsSave,
  RecordTypeRegistration,
} from "@getbroccoli/sdk/records";

import { expect, OWNER, recordsHandle, test } from "#test/support";

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    "acme.garage.Van": true;
  }
}

test("hands a custom field to setFields and leaves the row alone", async ({ orm, transact }) => {
  const { records, recordId, read, written } = await vanRecords(orm);
  const change: RecordFieldSave = { recordType, recordId, field: VIN, value: "WF0XXX" };
  await transact((tx) => records.saveField(OWNER, tx, change));

  expect(written).toEqual([{ recordType, recordId, values: { [VIN]: "WF0XXX" } }]);
  expect(await read()).toEqual({ name: "Transit" });
});

test("refuses a save mixing a custom field with the record's own fields", async ({
  orm,
  transact,
}) => {
  const { records, recordId, read, written } = await vanRecords(orm);
  const change: RecordFieldsSave = { recordType, recordId, values: { name: "Van", [VIN]: "WF0" } };

  await expect(transact((tx) => records.saveFields(OWNER, tx, change))).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Save custom fields apart from the record's own fields.",
  });
  expect(written).toEqual([]);
  expect(await read()).toEqual({ name: "Transit" });
});

const recordType = "acme.garage.Van";
const VIN = "acme.garage.vin";
const vans = pgTable("test_vans", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  name: text().notNull(),
  fields: jsonb().notNull(),
});
const fields: FieldDescription[] = [{ name: "name", label: "Name", kind: "text" }];

/** One van, of a type taking custom fields with one a module declares, whose writes `written` records. */
async function vanRecords(orm: Orm) {
  await orm.execute(
    sql`create table test_vans (id uuid primary key default uuidv7(), name text not null, fields jsonb not null default '{}')`,
  );
  const [{ id: recordId } = { id: "" }] = await orm
    .insert(vans)
    .values({ name: "Transit", fields: {} })
    .returning({ id: vans.id });
  const read = async (ids: readonly string[]) =>
    (await orm.select().from(vans).where(anyOf(vans.id, ids))).map(({ id, name }) => ({
      id,
      title: name,
      values: { name },
    }));
  const registration = {
    graphqlType: "RecordRow",
    canonicalId: (id) => id,
    loadRecords: async (ids) => new Map((await read(ids)).map((row) => [row.id, row])),
    readableIds: async (_ctx, ids) => new Set((await read(ids)).map(({ id }) => id)),
    editableIds: async (_ctx, ids) => new Set((await read(ids)).map(({ id }) => id)),
    editableFields: ["name", VIN],
    customFields: {
      label: "Vans",
      builtInFields: fields,
      hasList: false,
      read: () => Promise.resolve(new Map()),
      column: vans.fields,
    },
    port: {
      label: "Van",
      labelPlural: "Vans",
      object: "example",
      title: "name",
      fields: [...fields, { name: VIN, label: "VIN", kind: "text" }],
      storage: { table: vans, id: vans.id, columns: { name: vans.name } },
      list: () => Promise.reject(new Error("Unexpected list")),
      read: async (_ctx, ids) => new Map((await read(ids)).map((row) => [row.id, row])),
    },
  } satisfies RecordTypeRegistration;
  const written: unknown[] = [];
  const records = recordsHandle(
    orm,
    { [recordType]: registration },
    (_ctx, _tx, type, id, values) => {
      written.push({ recordType: type, recordId: id, values });
      return Promise.resolve();
    },
  );
  return {
    records,
    recordId,
    written,
    read: async () => (await read([recordId]))[0]?.values,
  };
}
