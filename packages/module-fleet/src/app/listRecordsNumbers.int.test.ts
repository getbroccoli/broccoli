import { integer, pgTable, sql, text, uuid } from "@broccoli/sdk/db";
import { listRecords } from "@broccoli/sdk/records";

import { expect, signedIn, test } from "#test/support";

test.for([
  {
    name: "filters integers by a fractional lower bound",
    args: { filter: [{ field: "amount", from: 1.5, to: null }] },
    expected: [2, 3],
  },
  {
    name: "sorts integers in ascending order with missing amounts last",
    args: { order: { field: "amount", direction: "ASC" } },
    expected: [1, 2, 3, null],
  },
] as const)("$name", async ({ args, expected }, { orm }) => {
  await orm.execute(sql`
    create table test_amounts (id uuid primary key default uuidv7(), name text not null, amount integer)
  `);
  await orm.insert(amounts).values([
    { name: "A", amount: null },
    { name: "B", amount: 2 },
    { name: "C", amount: 3 },
    { name: "D", amount: 1 },
  ]);
  const caller = signedIn(orm, {
    employeeId: null,
    grants: [
      {
        key: "acme.fleet.truck.read.all",
        object: "acme.fleet.truck",
        actions: ["read"],
        scope: "all",
      },
    ],
  });

  const page = await listRecords(caller, args, {
    db: orm,
    table: amounts,
    id: amounts.id,
    title: amounts.name,
    scope: { object: "acme.fleet.truck" },
    fields: [
      { name: "name", label: "Name", kind: "text" },
      { name: "amount", label: "Amount", kind: "number", filterable: true, sortable: true },
    ],
    columns: { name: amounts.name, amount: amounts.amount },
    toRecord: ({ id, name, amount }) => ({ id, title: name, values: { name, amount } }),
  });

  expect(page.edges.map(({ node }) => node.values.amount)).toEqual(expected);
});

const amounts = pgTable("test_amounts", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  name: text("name").notNull(),
  amount: integer("amount"),
});
