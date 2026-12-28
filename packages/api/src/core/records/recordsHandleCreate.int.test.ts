import { ApplicationError } from "@getbroccoli/sdk";
import {
  eq,
  integer,
  type Orm,
  ormOf,
  pgTable,
  sql,
  text,
  type Transact,
  uniqueIndex,
  uuid,
} from "@getbroccoli/sdk/db";
import { type RecordCreate, recordStorage, storedRecordType } from "@getbroccoli/sdk/records";
import type { Grant } from "@getbroccoli/sdk/security";

import { EMPLOYEE, expect, ownerWith, recordsHandle, signedIn, test } from "#test/support";

test("creates a record and one history line with the fields filled in", async ({
  orm,
  seed,
  transact,
}) => {
  const { create, records } = await laptops(orm, transact);
  const sam = await seed.employee({ firstName: "Sam", lastName: "Lee" });

  const { id, values } = await create({ name: "  Laptop 1 ", holder: sam.id });

  expect(values).toMatchObject({ name: "Laptop 1", holder: sam.id, state: "NEW" });
  expect(await stored(orm)).toMatchObject([
    { id, name: "Laptop 1", holder: sam.id, state: "NEW", seats: null },
  ]);
  const { edges } = await records.readHistory(creatorIn(orm), recordType, id, {});
  expect(edges.map(({ node }) => node)).toMatchObject([
    {
      operation: "CREATED",
      changes: [
        { field: "name", oldValue: null, newValue: "Laptop 1" },
        { field: "state", newValue: "NEW", newLabel: "New" },
        { field: "holder", newValue: sam.id, newLabel: "Sam Lee" },
      ],
    },
  ]);
});

test("refuses every wrong value at once", async ({ orm, transact }) => {
  const { create } = await laptops(orm, transact);

  await expect(create({ name: "a".repeat(41), state: "GONE", seats: 1.5 })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [
      { field: "name", code: "too_long", message: "Name can have at most 40 characters." },
      { field: "state", code: "invalid_value" },
      { field: "seats", code: "invalid", message: "Seats must be a whole number from 1 to 8." },
    ],
  });
});

test("refuses a field a person may not fill in", async ({ orm, transact }) => {
  const { create } = await laptops(orm, transact);

  await expect(create({ name: "Laptop 1", tag: "T-9" })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Laptop has no field called tag.",
    fieldErrors: [{ field: "tag", code: "unknown" }],
  });
});

test("stores what fill sets, over what the person gave", async ({ orm, transact }) => {
  const { create } = await laptops(orm, transact, {
    fill: (_ctx, _tx, { name }) => Promise.resolve({ tag: `T-${String(name)}`, seats: null }),
  });

  await create({ name: "One", seats: 4 });

  expect(await stored(orm)).toMatchObject([{ name: "One", tag: "T-One", seats: null }]);
});

test("lets fill set a required field nobody gave", async ({ orm, transact }) => {
  const { create } = await laptops(orm, transact, {
    fill: () => Promise.resolve({ name: "Unnamed" }),
  });

  await create({});

  expect(await stored(orm)).toMatchObject([{ name: "Unnamed" }]);
});

test("refuses a create without a required field", async ({ orm, transact }) => {
  const { create } = await laptops(orm, transact);

  await expect(create({ name: " " })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "required" }],
  });
});

test("gives the module's own refusal before anything is stored", async ({ orm, transact }) => {
  const { create } = await laptops(orm, transact, {
    check: (_ctx, rows) =>
      Promise.resolve(rows.map(({ name }) => refusalOf(`No room for ${String(name)}.`))),
  });

  await expect(create({ name: "One" })).rejects.toMatchObject({ message: "No room for One." });
  expect(await stored(orm)).toEqual([]);
});

test("names the field whose value another record has", async ({ orm, transact }) => {
  const { create } = await laptops(orm, transact);
  await create({ name: "One" });

  await expect(create({ name: "ONE", seats: 2 })).rejects.toMatchObject({
    message: "Another laptop already has this name.",
    fieldErrors: [{ field: "name", code: "taken" }],
  });
});

test("names no field a person filled in for a clash on what fill set", async ({
  orm,
  transact,
}) => {
  const { create } = await laptops(orm, transact, { fill: () => Promise.resolve({ number: 1 }) });
  await create({ name: "One" });

  await expect(create({ name: "Two" })).rejects.not.toBeInstanceOf(ApplicationError);
});

test("judges the create right on the stored record and leaves nothing of a refused one", async ({
  orm,
  seed,
  transact,
}) => {
  const { create, records, withCreate } = await laptops(orm, transact);
  const [sam, alex] = [await seed.employee(), await seed.employee()];
  const samOnly = signedIn(orm, {
    employeeId: sam.id,
    grants: [
      { key: "example.create.self", object: "example", actions: ["create"], scope: "self" },
      ...READS,
    ],
  });
  await create({ name: "Mine", holder: sam.id }, samOnly);

  const ids: string[] = [];
  const createFor = withCreate({
    created: (_ctx, _tx, { id }) => Promise.resolve(void ids.push(id)),
  });
  // The caller goes on in the same transaction, as a batch does.
  await transact(async (tx) => {
    const refused = records.create(samOnly, tx, {
      recordType,
      values: { name: "Theirs", holder: alex.id },
    });
    await expect(refused).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  await expect(createFor({ name: "Theirs", holder: alex.id }, samOnly)).rejects.toThrow();

  expect(await stored(orm)).toMatchObject([{ name: "Mine" }]);
  expect(ids).toEqual([]);
  expect(await orm.execute(sql`select count(*)::int from record_history`)).toMatchObject({
    rows: [{ count: 1 }],
  });
});

test("refuses a person who may create none before it reads the values", async ({
  orm,
  transact,
}) => {
  const { create } = await laptops(orm, transact);

  await expect(create({ wrong: 1 }, EMPLOYEE)).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("refuses an agent that may only read", async ({ orm, transact }) => {
  const { create } = await laptops(orm, transact);
  const agent = signedIn(orm, {
    employeeId: null,
    profiles: ["OWNER"],
    agentConnection: { id: "connection-1", scopes: ["broccoli:read"] },
  });

  await expect(create({ name: "One" }, agent)).rejects.toMatchObject({
    message: "Allow your agent to change things in Broccoli first.",
  });
});

test("hands created what was given and stored, in the same transaction", async ({
  orm,
  transact,
}) => {
  const seen: unknown[] = [];
  const { create } = await laptops(orm, transact, {
    fill: () => Promise.resolve({ tag: "T-1" }),
    created: async (_ctx, tx, { id, given, values }) => {
      const [row] = await ormOf(tx).select().from(table).where(eq(table.id, id));
      seen.push({ given, tag: values.tag, stored: row?.tag });
    },
  });

  await create({ name: "One", seats: null });

  expect(seen).toEqual([{ given: { name: "One", state: "NEW" }, tag: "T-1", stored: "T-1" }]);
});

const recordType = "example";

const table = pgTable(
  "test_laptops",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    name: text("name").notNull(),
    state: text("state").notNull(),
    seats: integer("seats"),
    holder: uuid("holder"),
    tag: text("tag"),
    number: integer("number"),
  },
  ({ name, number }) => [
    uniqueIndex("test_laptops_name_idx").on(sql`lower(${name})`),
    uniqueIndex("test_laptops_number_idx").on(number),
  ],
);

const READS: Grant[] = [
  { key: "example.read.all", object: "example", actions: ["read"], scope: "all" },
  { key: "employee.read.all", object: "employee", actions: ["read"], scope: "all" },
];

/** Someone who may create every laptop. */
const creatorIn = (orm: Orm) =>
  ownerWith(orm, [
    { key: "example.create.all", object: "example", actions: ["create"], scope: "all" },
    ...READS,
  ]);

const stored = (orm: Orm) => orm.select().from(table);

const refusalOf = (message: string) => new ApplicationError("INVALID_INPUT", message);

/** A laptop type over a real table, whose create takes four of its five fields. */
async function laptops(orm: Orm, transact: Transact, parts: Partial<RecordCreate> = {}) {
  await orm.execute(sql`create table test_laptops (
    id uuid primary key default uuidv7(),
    name text not null, state text not null, seats integer, holder uuid, tag text, number integer
  )`);
  await orm.execute(sql`create unique index test_laptops_name_idx on test_laptops (lower(name))`);
  await orm.execute(sql`create unique index test_laptops_number_idx on test_laptops (number)`);
  const type = storedRecordType(orm, {
    storage: recordStorage({
      table,
      id: table.id,
      columns: {
        name: table.name,
        state: table.state,
        seats: table.seats,
        holder: table.holder,
        tag: table.tag,
        number: table.number,
      },
    }),
    permissions: { object: "example", editableFields: ["name"] },
    subject: table.holder,
    port: {
      label: "Laptop",
      labelPlural: "Laptops",
      title: "name",
      fields: [
        { name: "name", label: "Name", kind: "text", required: true, maxLength: 40 },
        {
          name: "state",
          label: "State",
          kind: "choice",
          options: [{ id: "NEW", label: "New" }],
          default: "NEW",
        },
        { name: "seats", label: "Seats", kind: "number", min: 1, max: 8, integer: true },
        { name: "holder", label: "Holder", kind: "person" },
        { name: "tag", label: "Tag", kind: "text" },
      ],
    },
  });
  const handleOf = (create: Partial<RecordCreate>) =>
    recordsHandle(orm, {
      [recordType]: {
        ...type,
        create: { fields: ["name", "state", "seats", "holder"], ...create },
      },
    });
  const withCreate = (create: Partial<RecordCreate>) => {
    const records = handleOf(create);
    return (values: Record<string, unknown>, ctx = creatorIn(orm)) =>
      transact((tx) => records.create(ctx, tx, { recordType, values }));
  };
  return { records: handleOf(parts), create: withCreate(parts), withCreate };
}
