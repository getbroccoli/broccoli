import { integer, numeric, type Orm, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import {
  listRecords,
  recordStorage,
  type FieldDescription,
  type RecordListSource,
  type RecordStorage,
} from "@getbroccoli/sdk/records";
import { queryCounter } from "@getbroccoli/sdk/testing";
import { expectTypeOf } from "vitest";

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
    scope: { object: "acme.example.asset" },
    fields,
    columns: { name: amounts.name, amount: amounts.amount },
    toRecord: ({ id, name, amount }) => ({ id, title: name, values: { name, amount } }),
  });

  expect(page.edges.map(({ node }) => node.values.amount)).toEqual(expected);
});

test("pages in exact decimal order when two amounts round to the same number", async ({ orm }) => {
  const source = await decimalSource(orm);
  // Both amounts round to 0.1 in the record. Their exact order is the reverse of their titles.
  await orm.insert(decimals).values([
    { name: "A", amount: "0.100000000000000012" },
    { name: "B", amount: "0.10000000000000001" },
  ]);
  const args = { first: 1, order: { field: "amount", direction: "ASC" } } as const;

  const first = await listRecords(SYSTEM, args, source);
  expect(first.edges.map(({ node }) => node.title)).toEqual(["B"]);
  expect(first.pageInfo.hasNextPage).toBe(true);
  expect(first.pageInfo.endCursor).toEqual(expect.any(String));

  const second = await listRecords(SYSTEM, { ...args, after: first.pageInfo.endCursor }, source);
  expect(second.edges.map(({ node }) => node.title)).toEqual(["A"]);
  expect(second.pageInfo.hasNextPage).toBe(false);
});

test("lists the same filtered and sorted rows with record storage as with explicit columns", async ({
  orm,
}) => {
  const { table, id, columns, ...source } = await decimalSource(orm);
  await orm.insert(table).values([
    { name: "A", amount: "12.5" },
    { name: "B", amount: "3.5" },
    { name: "C", amount: "0.5" },
  ]);
  const args = {
    filter: [{ field: "amount", from: 1, to: null }],
    order: { field: "amount", direction: "ASC" },
  } as const;
  const explicit = await listRecords(SYSTEM, args, { ...source, table, id, columns });
  const storage = recordStorage({ table, id, columns });
  const declared = await listRecords(SYSTEM, args, { ...source, storage });

  expect(explicit.edges.map(({ node }) => node.title)).toEqual(["B", "A"]);
  expect(declared).toEqual(explicit);
});

test("record storage only takes columns from its table", () => {
  expectTypeOf(() =>
    recordStorage({ table: amounts, id: amounts.id, columns: { amount: amounts.amount } }),
  ).returns.toExtend<RecordStorage>();
  expectTypeOf(() => {
    // @ts-expect-error The id must belong to amounts.
    recordStorage({ table: amounts, id: decimals.id, columns: {} });
    // @ts-expect-error The mapped column must belong to amounts.
    recordStorage({ table: amounts, id: amounts.id, columns: { amount: decimals.amount } });
  }).returns.toEqualTypeOf<void>();
});

test("preserves the record's own __exactNumber column when ordering by amount", async ({ orm }) => {
  const source = await decimalSource(orm);
  await orm.insert(decimals).values({ name: "A", amount: "12.5", __exactNumber: "kept" });

  const page = await listRecords(SYSTEM, { order: { field: "amount", direction: "ASC" } }, source);

  expect(page.edges.map(({ node }) => node.values.note)).toEqual(["kept"]);
});

test.for([
  {
    name: "accepts a high-precision decimal",
    value: "1234567890123456789012345678901234567890.12345678901234567890",
    accepted: true,
  },
  { name: "accepts a negative fraction", value: "-0.5", accepted: true },
  { name: "accepts NaN", value: "NaN", accepted: true },
  { name: "refuses exponent notation", value: "1e5", accepted: false },
  { name: "refuses a trailing decimal point", value: "1.", accepted: false },
  { name: "refuses a missing integer part", value: ".5", accepted: false },
  { name: "refuses leading whitespace", value: " 1", accepted: false },
  { name: "refuses a JSON number", value: 1, accepted: false },
  { name: "refuses more than 131072 integer digits", value: "9".repeat(131073), accepted: false },
  {
    name: "refuses more than 16383 fractional digits",
    value: "0." + "1".repeat(16384),
    accepted: false,
  },
])("a numeric cursor $name", async ({ value, accepted }, { orm }) => {
  const counter = queryCounter(orm);
  const source = await decimalSource(counter.orm);
  const id = "00000000-0000-4000-8000-000000000001";
  const after = Buffer.from(JSON.stringify(["amount", "ASC", false, value, "A", id])).toString(
    "base64url",
  );
  const list = async () =>
    listRecords(SYSTEM, { order: { field: "amount", direction: "ASC" }, after }, source);

  if (accepted) {
    const page = await list();
    expect(page.edges).toEqual([]);
    return;
  }

  const { queries } = await counter.count(async () => {
    await expect(list()).rejects.toMatchObject({
      name: "ApplicationError",
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "after", code: "invalid" }],
    });
  });
  expect(queries).toBe(0);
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
  __exactNumber: text("note"),
});

async function decimalSource(orm: Orm) {
  await orm.execute(sql`
    create table test_decimal_amounts (id uuid primary key default uuidv7(), name text not null, amount numeric, note text)
  `);
  return {
    db: orm,
    table: decimals,
    id: decimals.id,
    title: decimals.name,
    scope: { object: "acme.example.asset" },
    fields,
    columns: { name: decimals.name, amount: decimals.amount },
    toRecord: ({ id, name, amount, __exactNumber }) => ({
      id,
      title: name,
      values: { name, amount: amount === null ? null : Number(amount), note: __exactNumber },
    }),
  } satisfies RecordListSource<typeof decimals>;
}
