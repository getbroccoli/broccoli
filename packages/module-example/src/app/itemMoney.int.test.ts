import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordFieldSave } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  companyService,
  expect,
  itemRecords,
  itemRecordType,
  seedItem,
  SYSTEM,
  test,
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

test("shows cost changes in history as amounts in their own currency", async ({ orm, seed }) => {
  const { records, asAdmin, transact } = await itemRecords(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1" });

  await transact((tx) => records.saveField(asAdmin(), tx, costSave(itemId, gbp)));
  await transact((tx) => records.saveField(asAdmin(), tx, costSave(itemId, eur)));

  const history = await records.readHistory(SYSTEM, "acme.example.Item", itemId, {});
  expect(history.edges.map(({ node }) => node.changes)).toMatchObject([
    [{ field: "cost", oldValue: "£186.40", newValue: "€12.50" }],
    [{ field: "cost", oldValue: null, newValue: "£186.40" }],
  ]);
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

function costSave(recordId: string, value: unknown): RecordFieldSave {
  return { recordType: "acme.example.Item", recordId, field: "cost", value };
}

async function readCost(orm: Orm, ctx: SecurityContext, itemId: string) {
  const rows = await itemRecordType(orm).port!.read(ctx, [itemId]);
  return rows.get(itemId)!.values.cost;
}
