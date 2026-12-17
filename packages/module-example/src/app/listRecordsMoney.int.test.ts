import { bigint, pgTable, sql, text, uuid, type Connection, type Orm } from "@getbroccoli/sdk/db";
import {
  listRecords,
  recordStorage,
  type PortRecord,
  type RecordListSource,
} from "@getbroccoli/sdk/records";

import { expect, ITEM_TYPE, itemLabelPort, seedItem, SYSTEM, test } from "#test/support";
import { exampleItems } from "../db";

test("orders items by cost within each currency, currencies by code", async ({ orm }) => {
  const { gbp1000, gbp900, eur500 } = await costedItems(orm);

  const page = await itemLabelPort(orm).listRecords(SYSTEM, ITEM_TYPE, {
    order: { field: "cost", direction: "ASC" },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([eur500, gbp900, gbp1000]);
});

test.for(["ASC", "DESC"] as const)(
  "pages by cost in %s order with missing costs last when the returned records omit cost",
  async (direction, { orm }) => {
    const { gbp1000, gbp900, eur500 } = await costedItems(orm);
    const noCost = await seedItem(orm, { reference: "D" });
    const source = itemsWithoutCost(orm);
    const orderedCosts =
      direction === "ASC" ? [eur500, gbp900, gbp1000] : [gbp1000, gbp900, eur500];
    let after: string | null = null;

    for (const id of [...orderedCosts, noCost]) {
      const { edges, pageInfo }: Connection<PortRecord> = await listRecords(
        SYSTEM,
        { order: { field: "cost", direction }, first: 1, after },
        source,
      );

      expect(edges.map(({ node }) => node.id)).toEqual([id]);
      expect(pageInfo.hasNextPage).toBe(id !== noCost);
      after = pageInfo.endCursor;
    }
  },
);

test.for([
  { name: "nonnumeric minor text", values: [false, "GBP", "not-a-number"] },
  { name: "an impossible empty tuple", values: [true, "GBP", "900"] },
  { name: "an unsupported nonempty currency", values: [false, "ZZZ", "900"] },
  { name: "a noncanonical minor", values: [false, "GBP", "0900"] },
] as const)("refuses a cost cursor with $name", async ({ values }, { orm }) => {
  const id = "00000000-0000-4000-8000-000000000001";
  const after = Buffer.from(JSON.stringify(["cost", "ASC", ...values, "A", id])).toString(
    "base64url",
  );

  await expect(async () =>
    listRecords(
      SYSTEM,
      { order: { field: "cost", direction: "ASC" }, after },
      itemsWithoutCost(orm),
    ),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "after", code: "invalid" }],
  });
});

test("continues after an item without a cost using its empty cost cursor", async ({ orm }) => {
  const gbp900 = await seedItem(orm, { reference: "A", costMinor: 900n, costCurrency: "GBP" });
  const noCost = await seedItem(orm, { reference: "B" });
  const source = itemsWithoutCost(orm);

  const first = await listRecords(
    SYSTEM,
    { order: { field: "cost", direction: "ASC" }, first: 1 },
    source,
  );
  const second = await listRecords(
    SYSTEM,
    { order: { field: "cost", direction: "ASC" }, first: 1, after: first.pageInfo.endCursor },
    source,
  );
  const third = await listRecords(
    SYSTEM,
    { order: { field: "cost", direction: "ASC" }, first: 1, after: second.pageInfo.endCursor },
    source,
  );

  expect(first.edges.map(({ node }) => node.id)).toEqual([gbp900]);
  expect(first.pageInfo.hasNextPage).toBe(true);
  expect(second.edges.map(({ node }) => node.id)).toEqual([noCost]);
  expect(second.pageInfo.hasNextPage).toBe(false);
  expect(third.edges).toEqual([]);
});

test("filters a cost range in one currency", async ({ orm }) => {
  const { gbp900 } = await costedItems(orm);
  await seedItem(orm, { reference: "EUR", costMinor: 900n, costCurrency: "EUR" });

  const page = await itemLabelPort(orm).listRecords(SYSTEM, ITEM_TYPE, {
    filter: [
      {
        field: "cost",
        fromJson: { minor: "800", currency: "GBP" },
        toJson: { minor: "950", currency: "GBP" },
      },
    ],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([gbp900]);
});

test("matches an equal cost only in the same currency", async ({ orm }) => {
  const gbp900 = await seedItem(orm, { reference: "GBP", costMinor: 900n, costCurrency: "GBP" });
  await seedItem(orm, { reference: "EUR", costMinor: 900n, costCurrency: "EUR" });

  const page = await itemLabelPort(orm).listRecords(SYSTEM, ITEM_TYPE, {
    filter: [{ field: "cost", equalsJson: { minor: "900", currency: "GBP" } }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([gbp900]);
});

test("filters costs by a same-currency inclusion list", async ({ orm }) => {
  const gbp900 = await seedItem(orm, { reference: "A", costMinor: 900n, costCurrency: "GBP" });
  const gbp1000 = await seedItem(orm, { reference: "B", costMinor: 1000n, costCurrency: "GBP" });
  await seedItem(orm, { reference: "C", costMinor: 900n, costCurrency: "EUR" });
  await seedItem(orm, { reference: "D" });

  const page = await itemLabelPort(orm).listRecords(SYSTEM, ITEM_TYPE, {
    filter: [
      {
        field: "cost",
        inJson: [
          { minor: "900", currency: "GBP" },
          { minor: "1000", currency: "GBP" },
        ],
      },
    ],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([gbp900, gbp1000]);
});

test("keeps other currencies and missing costs in a same-currency exclusion list", async ({
  orm,
}) => {
  const gbp1000 = await seedItem(orm, { reference: "B", costMinor: 1000n, costCurrency: "GBP" });
  await seedItem(orm, { reference: "A", costMinor: 900n, costCurrency: "GBP" });
  const eur900 = await seedItem(orm, { reference: "C", costMinor: 900n, costCurrency: "EUR" });
  const noCost = await seedItem(orm, { reference: "D" });

  const page = await itemLabelPort(orm).listRecords(SYSTEM, ITEM_TYPE, {
    filter: [{ field: "cost", notInJson: [{ minor: "900", currency: "GBP" }] }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([gbp1000, eur900, noCost]);
});

test("refuses a cost range across two currencies", async ({ orm }) => {
  await costedItems(orm);

  await expect(
    itemLabelPort(orm).listRecords(SYSTEM, ITEM_TYPE, {
      filter: [
        {
          field: "cost",
          fromJson: { minor: "800", currency: "GBP" },
          toJson: { minor: "950", currency: "EUR" },
        },
      ],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "filter.cost", code: "invalid" }],
  });
});

test("lists costs as JSON money", async ({ orm }) => {
  await seedItem(orm, { reference: "I-1", costMinor: 18640n, costCurrency: "GBP" });

  const page = await itemLabelPort(orm).listRecords(SYSTEM, ITEM_TYPE, { fields: ["cost"] });

  expect(page.edges.map(({ node }) => node.values)).toEqual([
    { cost: { minor: "18640", currency: "GBP" } },
  ]);
});

test("orders costs with a currency column backed by a Postgres enum", async ({ orm }) => {
  const source = await enumMoneySource(orm);
  await orm.execute(sql`
    insert into test_money_items (reference, cost_minor, cost_currency) values
      ('A EUR', 500, 'EUR'),
      ('B GBP low', 900, 'GBP'),
      ('C GBP high', 9007199254740993, 'GBP'),
      ('D missing', null, null)
  `);

  const first = await listRecords(
    SYSTEM,
    { order: { field: "cost", direction: "ASC" }, first: 2 },
    source,
  );
  const second = await listRecords(
    SYSTEM,
    { order: { field: "cost", direction: "ASC" }, first: 2, after: first.pageInfo.endCursor },
    source,
  );

  expect(first.edges.map(({ node }) => [node.title, node.values.cost])).toEqual([
    ["A EUR", { minor: "500", currency: "EUR" }],
    ["B GBP low", { minor: "900", currency: "GBP" }],
  ]);
  expect(first.pageInfo.hasNextPage).toBe(true);
  expect(second.edges.map(({ node }) => [node.title, node.values.cost])).toEqual([
    ["C GBP high", { minor: "9007199254740993", currency: "GBP" }],
    ["D missing", null],
  ]);
  expect(second.pageInfo.hasNextPage).toBe(false);
});

async function costedItems(orm: Orm) {
  return {
    gbp1000: await seedItem(orm, { reference: "A", costMinor: 1000n, costCurrency: "GBP" }),
    gbp900: await seedItem(orm, { reference: "B", costMinor: 900n, costCurrency: "GBP" }),
    eur500: await seedItem(orm, { reference: "C", costMinor: 500n, costCurrency: "EUR" }),
  };
}

function itemsWithoutCost(orm: Orm): RecordListSource<typeof exampleItems> {
  return {
    db: orm,
    title: exampleItems.reference,
    scope: { object: "acme.example.item" },
    storage: recordStorage({
      table: exampleItems,
      id: exampleItems.id,
      columns: { reference: exampleItems.reference },
      money: { cost: { minor: exampleItems.costMinor, currency: exampleItems.costCurrency } },
    }),
    fields: [{ name: "cost", label: "Cost", kind: "money", sortable: true }],
    toRecord: ({ id, reference }) => ({
      id,
      title: reference,
      values: { reference },
    }),
  };
}

const enumMoneyItems = pgTable("test_money_items", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  reference: text("reference").notNull(),
  costMinor: bigint("cost_minor", { mode: "bigint" }),
  // The database column is a test-local Postgres enum; Drizzle maps it as text.
  costCurrency: text("cost_currency"),
});

async function enumMoneySource(orm: Orm) {
  await orm.execute(sql`create type test_money_currency as enum ('GBP', 'EUR')`);
  await orm.execute(sql`
    create table test_money_items (
      id uuid primary key default uuidv7(),
      reference text not null,
      cost_minor bigint,
      cost_currency test_money_currency
    )
  `);
  return {
    db: orm,
    title: enumMoneyItems.reference,
    scope: { object: "acme.example.item" },
    storage: recordStorage({
      table: enumMoneyItems,
      id: enumMoneyItems.id,
      columns: { reference: enumMoneyItems.reference },
      money: { cost: { minor: enumMoneyItems.costMinor, currency: enumMoneyItems.costCurrency } },
    }),
    fields: [{ name: "cost", label: "Cost", kind: "money", sortable: true }],
    toRecord: ({ id, reference, costMinor, costCurrency }: typeof enumMoneyItems.$inferSelect) => ({
      id,
      title: reference,
      values: {
        reference,
        cost:
          costMinor === null || costCurrency === null
            ? null
            : { minor: costMinor.toString(), currency: costCurrency },
      },
    }),
  } satisfies RecordListSource<typeof enumMoneyItems>;
}
