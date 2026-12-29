import { bigint, char, pgTable, uuid, type Orm } from "@getbroccoli/sdk/db";
import { recordStorage, type RecordFieldSave } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { assert } from "vitest";

import {
  ADMIN,
  ITEM_TYPE,
  companyService,
  expect,
  itemRecords,
  itemRecordType,
  recordsHandle,
  seedItem,
  SYSTEM,
  test,
  testTransactor,
} from "#test/support";
import { itemRepository } from "../db";

test("saves an item's cost to both columns and reads it back as JSON money", async ({
  orm,
  seed,
}) => {
  const { records, asAdmin, transact } = await itemRecords(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1" });

  await transact((tx) => records.saveField(asAdmin(), tx, costSave(itemId, gbp)));

  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([
    { costMinor: 18640n, costCurrency: "GBP" },
  ]);
  expect(await readCost(orm, SYSTEM, itemId)).toEqual(gbp);
});

test("keeps a saved cost's own currency when the company currency changes", async ({
  orm,
  seed,
}) => {
  const { records, asAdmin, transact } = await itemRecords(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1" });
  await transact((tx) => records.saveField(asAdmin(), tx, costSave(itemId, eur)));

  await companyService(orm).setCurrency(ADMIN, "JPY");

  expect(await readCost(orm, SYSTEM, itemId)).toEqual(eur);
});

test.for([
  { name: "a fractional minor", value: { minor: "1.5", currency: "GBP" } },
  { name: "an unknown currency", value: { minor: "100", currency: "ZZZ" } },
  { name: "a minor beyond int64", value: { minor: "9223372036854775808", currency: "GBP" } },
  { name: "a plain number", value: 18640 },
])("refuses a cost with $name and keeps the saved one", async ({ value }, { orm, seed }) => {
  const { records, asAdmin, transact } = await itemRecords(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1", costMinor: 18640n, costCurrency: "GBP" });

  await expect(
    transact((tx) => records.saveField(asAdmin(), tx, costSave(itemId, value))),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "cost", code: "invalid" }],
  });

  expect(await readCost(orm, SYSTEM, itemId)).toEqual(gbp);
});

test("writes no history when the saved cost is unchanged", async ({ orm, seed }) => {
  const { records, asAdmin, transact } = await itemRecords(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1", costMinor: 18640n, costCurrency: "GBP" });

  await transact((tx) => records.saveField(asAdmin(), tx, costSave(itemId, gbp)));

  const history = await records.readHistory(SYSTEM, "acme.example.Item", itemId, {});
  expect(history.edges).toEqual([]);
});

test("saves a cost change that a number-mode column would round away", async ({ orm }) => {
  const registration = itemRecordType(orm);
  assert("permissions" in registration && registration.port);
  const table = numberModeItems;
  const storage = recordStorage({
    table,
    id: table.id,
    columns: {},
    money: { cost: { minor: table.costMinor, currency: table.costCurrency } },
  });
  const records = recordsHandle(orm, {
    [ITEM_TYPE]: { ...registration, port: { ...registration.port, storage } },
  });
  const itemId = await seedItem(orm, {
    reference: "I-1",
    costMinor: 9007199254740993n,
    costCurrency: "GBP",
  });
  const cost = { minor: "9007199254740992", currency: "GBP" };

  await testTransactor(orm)((tx) => records.saveField(SYSTEM, tx, costSave(itemId, cost)));

  expect(await readCost(orm, SYSTEM, itemId)).toEqual(cost);
  const history = await records.readHistory(SYSTEM, ITEM_TYPE, itemId, {});
  expect(history.edges.map(({ node }) => node.changes)).toMatchObject([
    [{ field: "cost", oldValue: '{"minor":"9007199254740993","currency":"GBP"}' }],
  ]);
});

test("keeps the exact cost and its display label in history", async ({ orm, seed }) => {
  const { records, asAdmin, transact } = await itemRecords(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1" });

  await transact((tx) => records.saveField(asAdmin(), tx, costSave(itemId, gbp)));
  await transact((tx) => records.saveField(asAdmin(), tx, costSave(itemId, eur)));

  const history = await records.readHistory(SYSTEM, "acme.example.Item", itemId, {});
  expect(history.edges.map(({ node }) => node.changes)).toMatchObject([
    [
      {
        field: "cost",
        oldValue: JSON.stringify(gbp),
        oldLabel: "£186.40",
        newValue: JSON.stringify(eur),
        newLabel: "€12.50",
      },
    ],
    [{ field: "cost", oldValue: null, newValue: JSON.stringify(gbp), newLabel: "£186.40" }],
  ]);
});

test("identifies each currency in history when only the currency changes", async ({
  orm,
  seed,
}) => {
  const { records, asAdmin, transact } = await itemRecords(orm, seed);
  const usd = { minor: "1250", currency: "USD" };
  const cad = { minor: "1250", currency: "CAD" };
  const itemId = await seedItem(orm, { reference: "I-1", costMinor: 1250n, costCurrency: "USD" });

  await transact((tx) => records.saveField(asAdmin(), tx, costSave(itemId, cad)));

  const history = await records.readHistory(SYSTEM, "acme.example.Item", itemId, {});
  expect(history.edges.map(({ node }) => node.changes)).toMatchObject([
    [
      {
        field: "cost",
        oldValue: JSON.stringify(usd),
        oldLabel: "US$12.50",
        newValue: JSON.stringify(cad),
        newLabel: "CA$12.50",
      },
    ],
  ]);
});

test("reads cost history saved with only display text", async ({ orm, seed }) => {
  const { records, transact } = await itemRecords(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1" });
  const change = { field: "cost", oldValue: "£186.40", newValue: "€12.50" };
  await transact((tx) =>
    records.trusted(tx).appendHistory(SYSTEM, {
      recordType: "acme.example.Item",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [{ recordId: itemId, changes: [change] }],
    }),
  );

  const history = await records.readHistory(SYSTEM, "acme.example.Item", itemId, {});

  expect(history.edges.map(({ node }) => node.changes)).toMatchObject([[change]]);
});

test("clears an item's cost from both columns", async ({ orm, seed }) => {
  const { records, asAdmin, transact } = await itemRecords(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1", costMinor: 18640n, costCurrency: "GBP" });

  await transact((tx) => records.saveField(asAdmin(), tx, costSave(itemId, null)));

  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([
    { costMinor: null, costCurrency: null },
  ]);
  expect(await readCost(orm, SYSTEM, itemId)).toBeNull();
});

const gbp = { minor: "18640", currency: "GBP" };
const eur = { minor: "1250", currency: "EUR" };

const numberModeItems = pgTable("example_items", {
  id: uuid("id"),
  costMinor: bigint("cost_minor", { mode: "number" }),
  costCurrency: char("cost_currency", { length: 3 }),
});

function costSave(recordId: string, value: unknown): RecordFieldSave {
  return { recordType: "acme.example.Item", recordId, field: "cost", value };
}

async function readCost(orm: Orm, ctx: SecurityContext, itemId: string) {
  const rows = await itemRecordType(orm).port!.read(ctx, [itemId]);
  return rows.get(itemId)!.values.cost;
}
