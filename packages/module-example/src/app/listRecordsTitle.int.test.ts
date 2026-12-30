import { type Orm, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import {
  listRecords,
  type FieldDescription,
  type RecordListSource,
} from "@getbroccoli/sdk/records";

import { expect, SYSTEM, test } from "#test/support";

test("pages through records by a title that is a formula", async ({ orm }) => {
  const source = await tripSource(orm);

  const first = await listRecords(SYSTEM, { first: 1 }, source);
  const second = await listRecords(SYSTEM, { first: 1, after: first.pageInfo.endCursor }, source);

  expect([...first.edges, ...second.edges].map(({ node }) => node.title)).toEqual([
    "Trip to Leeds",
    "Trip to York",
  ]);
  expect(second.pageInfo.hasNextPage).toBe(false);
});

test.for([
  { name: "the word search", args: { search: "york" } },
  { name: "a title match", args: { titleContains: "to york" } },
])("finds a record by its formula title with $name", async ({ args }, { orm }) => {
  const source = await tripSource(orm);

  const page = await listRecords(SYSTEM, args, source);

  expect(page.edges.map(({ node }) => node.title)).toEqual(["Trip to York"]);
});

const fields = [
  { name: "name", label: "Name", kind: "text", searchable: true },
] satisfies FieldDescription[];

const trips = pgTable("test_trips", { id: uuid("id").primaryKey() });

const stops = pgTable("test_stops", {
  id: uuid("id").primaryKey(),
  tripId: uuid("trip_id").notNull(),
  city: text("city").notNull(),
});

/** Trips named by their stop, which another table with an `id` of its own holds. */
async function tripSource(orm: Orm) {
  await orm.execute(sql`create table test_trips (id uuid primary key)`);
  await orm.execute(
    sql`create table test_stops (id uuid primary key, trip_id uuid not null, city text not null)`,
  );
  await orm.insert(trips).values([{ id: tripId(1) }, { id: tripId(2) }]);
  await orm.insert(stops).values([
    { id: tripId(3), tripId: tripId(1), city: "York" },
    { id: tripId(4), tripId: tripId(2), city: "Leeds" },
  ]);
  return {
    db: orm,
    table: trips,
    id: trips.id,
    title: sql`(select 'Trip to ' || ${stops.city} from ${stops} where ${stops.tripId} = ${trips.id})`,
    titleField: "name",
    scope: { object: "acme.example.asset" },
    fields,
    columns: {},
    toRecord: ({ id }, title) => ({ id, title, values: { name: title } }),
  } satisfies RecordListSource<typeof trips>;
}

function tripId(number: number): string {
  return `00000000-0000-4000-8000-00000000000${number}`;
}
