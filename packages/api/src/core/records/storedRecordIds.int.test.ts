import { type Orm, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import { recordStorage, storedRecordType } from "@getbroccoli/sdk/records";

import { expect, test } from "#test/support";

const row = "00000000-0000-4000-8000-000000000021";
const employee = "00000000-0000-4000-8000-0000000000aa";

test("an uppercase id finds the row and a malformed id does not", async ({ orm, transact }) => {
  const registered = await peopleType(orm);
  const asked = [row.toUpperCase(), "not-a-uuid"];

  expect([...(await registered.loadRecords(asked)).keys()]).toEqual([row]);
  expect([...(await registered.subjectsOf(asked)).entries()]).toEqual([[row, employee]]);
  const subjects = await transact((tx) => registered.processes!.readSubjects(tx, asked));
  expect([...subjects.entries()]).toEqual([[row, employee]]);
});

const people = pgTable("stored_people", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  holder: uuid("holder"),
});

async function peopleType(orm: Orm) {
  await orm.execute(
    sql`create table stored_people (
      id uuid primary key,
      title text not null,
      holder uuid
    )`,
  );
  await orm.insert(people).values({ id: row, title: "Ada", holder: employee });
  return storedRecordType(orm, {
    storage: recordStorage({
      table: people,
      id: people.id,
      columns: { title: people.title },
    }),
    permissions: { object: "example", editableFields: [] },
    port: {
      label: "Person",
      labelPlural: "People",
      title: "title",
      fields: [{ name: "title", label: "Title", kind: "text" }],
    },
    subject: people.holder,
    processes: {},
  });
}
