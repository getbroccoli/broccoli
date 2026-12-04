import { integer, numeric, pgTable, sql, text, uuid } from "@broccoli/sdk/db";
import { listRecords, type FieldDescription, type RecordListSource } from "@broccoli/sdk/records";

import { expect, SYSTEM, test } from "#test/support";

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
  const page = await listRecords(SYSTEM, args, {
    db: orm,
    table: amounts,
    id: amounts.id,
    title: amounts.name,
    scope: { object: "acme.fleet.truck" },
    fields,
    columns: { name: amounts.name, amount: amounts.amount },
    toRecord: ({ id, name, amount }) => ({ id, title: name, values: { name, amount } }),
  });

  expect(page.edges.map(({ node }) => node.values.amount)).toEqual(expected);
});

test("pages in exact decimal order when two amounts round to the same number", async ({ orm }) => {
  await orm.execute(sql`
    create table test_decimal_amounts (id uuid primary key default uuidv7(), name text not null, amount numeric)
  `);
  // Both amounts round to 0.1 in the record. Their exact order is the reverse of their titles.
  await orm.insert(decimals).values([
    { name: "A", amount: "0.100000000000000012" },
    { name: "B", amount: "0.10000000000000001" },
  ]);
  const source: RecordListSource<typeof decimals> = {
    db: orm,
    table: decimals,
    id: decimals.id,
    title: decimals.name,
    scope: { object: "acme.fleet.truck" },
    fields,
    columns: { name: decimals.name, amount: decimals.amount },
    toRecord: ({ id, name, amount }) => ({
      id,
      title: name,
      values: { name, amount: amount === null ? null : Number(amount) },
    }),
  };
  const args = { first: 1, order: { field: "amount", direction: "ASC" } } as const;

  const first = await listRecords(SYSTEM, args, source);
  expect(first.edges.map(({ node }) => node.title)).toEqual(["B"]);
  expect(first.pageInfo.hasNextPage).toBe(true);
  expect(first.pageInfo.endCursor).toEqual(expect.any(String));

  const second = await listRecords(SYSTEM, { ...args, after: first.pageInfo.endCursor }, source);
  expect(second.edges.map(({ node }) => node.title)).toEqual(["A"]);
  expect(second.pageInfo.hasNextPage).toBe(false);
});

const fields: FieldDescription[] = [
  { name: "name", label: "Name", kind: "text" },
  { name: "amount", label: "Amount", kind: "number", filterable: true, sortable: true },
];

const amounts = pgTable("test_amounts", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  name: text("name").notNull(),
  amount: integer("amount"),
});

const decimals = pgTable("test_decimal_amounts", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  name: text("name").notNull(),
  amount: numeric("amount"),
});
