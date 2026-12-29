import { type Orm, pgTable, sql, text, timestamp, uuid } from "@getbroccoli/sdk/db";
import { recordStorage, storedRecordType } from "@getbroccoli/sdk/records";
import type { Grant } from "@getbroccoli/sdk/security";

import { expect, signedIn, test } from "#test/support";

const id = "00000000-0000-4000-8000-000000000021";
const at = new Date("2026-06-01T15:04:05.000Z");

test("a timestamp value reads as ISO text", async ({ orm }) => {
  const port = await moments(orm);
  const reader = signedIn(orm, { employeeId: null, grants: [READ_ALL] });

  const found = await port.read(reader, [id]);

  expect(found.get(id)?.values.at).toBe(at.toISOString());
});

const momentRows = pgTable("stored_moments", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  at: timestamp("at", { withTimezone: true }),
});

const READ_ALL: Grant = {
  key: "example.read.all",
  object: "example",
  actions: ["read"],
  scope: "all",
};

async function moments(orm: Orm) {
  await orm.execute(sql`
    create table stored_moments (
      id uuid primary key,
      title text not null,
      at timestamp with time zone
    )
  `);
  await orm.insert(momentRows).values([{ id, title: "When", at }]);
  const { port } = storedRecordType(orm, {
    storage: recordStorage({
      table: momentRows,
      id: momentRows.id,
      columns: { title: momentRows.title, at: momentRows.at },
    }),
    permissions: { object: "example", editableFields: [] },
    port: {
      label: "Moment",
      labelPlural: "Moments",
      title: "title",
      fields: [
        { name: "title", label: "Title", kind: "text" },
        { name: "at", label: "At", kind: "datetime" },
      ],
    },
  });
  return port;
}
