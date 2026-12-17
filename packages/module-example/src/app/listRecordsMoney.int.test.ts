import type { Connection, Orm } from "@getbroccoli/sdk/db";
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

test("refuses a cost cursor with nonnumeric minor text", async ({ orm }) => {
  const id = "00000000-0000-4000-8000-000000000001";
  const after = Buffer.from(
    JSON.stringify(["cost", "ASC", false, "GBP", "not-a-number", "A", id]),
  ).toString("base64url");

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
