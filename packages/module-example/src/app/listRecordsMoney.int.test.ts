import type { Orm } from "@getbroccoli/sdk/db";

import { expect, ITEM_TYPE, itemLabelPort, seedItem, SYSTEM, test } from "#test/support";

test("orders items by cost within each currency, currencies by code", async ({ orm }) => {
  const { gbp1000, gbp900, eur500 } = await costedItems(orm);

  const page = await itemLabelPort(orm).listRecords(SYSTEM, ITEM_TYPE, {
    order: { field: "cost", direction: "ASC" },
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([eur500, gbp900, gbp1000]);
});

test("keeps the cost order across a currency boundary from page to page", async ({ orm }) => {
  const { gbp1000, gbp900, eur500 } = await costedItems(orm);
  const port = itemLabelPort(orm);
  const order = { field: "cost", direction: "ASC" } as const;

  const first = await port.listRecords(SYSTEM, ITEM_TYPE, { order, first: 2 });
  const second = await port.listRecords(SYSTEM, ITEM_TYPE, {
    order,
    first: 2,
    after: first.pageInfo.endCursor,
  });

  expect(first.edges.map(({ node }) => node.id)).toEqual([eur500, gbp900]);
  expect(second.edges.map(({ node }) => node.id)).toEqual([gbp1000]);
});

test("filters a cost range in one currency", async ({ orm }) => {
  const { gbp900 } = await costedItems(orm);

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
