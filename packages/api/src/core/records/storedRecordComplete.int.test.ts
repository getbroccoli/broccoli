import { type Orm, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import { type RecordCompletion, recordStorage, storedRecordType } from "@getbroccoli/sdk/records";
import type { Grant, SecurityContext } from "@getbroccoli/sdk/security";

import { expect, signedIn, test } from "#test/support";

const first = "00000000-0000-4000-8000-000000000011";
const second = "00000000-0000-4000-8000-000000000012";

test("complete cannot change a title it was given", async ({ orm }) => {
  const { port, reader } = await tasks(orm, (records) => {
    records[0]!.title = "changed";
    return records;
  });

  await expect(port.read(reader, [first])).rejects.toThrow(/title/i);
});

test("complete cannot change the order", async ({ orm }) => {
  const { port, reader } = await tasks(orm, (records) => [...records].reverse());

  await expect(port.list(reader, {})).rejects.toThrow(/order/i);
});

test("complete cannot drop a record by shortening the array", async ({ orm }) => {
  const { port, reader } = await tasks(orm, (records) => {
    (records as { length: number }).length = 1;
    return records;
  });

  await expect(port.read(reader, [first, second])).rejects.toThrow(/order/i);
});

test("an id read passes the caller to complete", async ({ orm }) => {
  let seen: SecurityContext | undefined;
  const { port, reader } = await tasks(orm, (records, ctx) => {
    seen = ctx;
    return records.map((record) => ({ ...record }));
  });

  await port.read(reader, [first]);

  expect(seen).toBe(reader);
});

const taskRows = pgTable("stored_tasks", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
});

const READ_ALL: Grant = {
  key: "example.read.all",
  object: "example",
  actions: ["read"],
  scope: "all",
};

async function tasks(orm: Orm, complete: RecordCompletion) {
  await orm.execute(sql`create table stored_tasks (id uuid primary key, title text not null)`);
  await orm.insert(taskRows).values([
    { id: first, title: "Same" },
    { id: second, title: "Same" },
  ]);
  const { port } = storedRecordType(orm, {
    storage: recordStorage({
      table: taskRows,
      id: taskRows.id,
      columns: { title: taskRows.title },
    }),
    permissions: { object: "example", editableFields: [] },
    port: {
      label: "Task",
      labelPlural: "Tasks",
      title: "title",
      fields: [{ name: "title", label: "Title", kind: "text" }],
    },
    complete,
  });
  return { port, reader: signedIn(orm, { employeeId: null, grants: [READ_ALL] }) };
}
