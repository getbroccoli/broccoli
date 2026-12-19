import { eq, type Orm } from "@getbroccoli/sdk/db";
import type { Grant } from "@getbroccoli/sdk/security";

import {
  assetPages,
  createRecordPortService,
  employeesHandle,
  exampleModule,
  expect,
  ITEM_TYPE,
  itemRecords,
  recordExportDependencies,
  recordsHandle,
  seedAsset,
  seedItem,
  signedIn,
  SYSTEM,
  test,
  withFormulaFields,
} from "#test/support";
import { exampleAssets, itemRepository } from "../db";

const READ_ALL_ITEMS: Grant = {
  key: "acme.example.item.read.all",
  object: "acme.example.item",
  actions: ["read"],
  scope: "all",
};

test("shows the linked asset's name on each listed item", async ({ orm }) => {
  const assetId = await seedAsset(orm, { name: "MacBook Air 13" });
  await seedItem(orm, { reference: "I-1", assetId });
  await seedItem(orm, { reference: "I-2" });

  const page = await itemPort(orm).listRecords(SYSTEM, ITEM_TYPE, {});

  expect(page.edges.map(({ node }) => [node.title, node.values.assetName])).toEqual([
    ["I-1", "MacBook Air 13"],
    ["I-2", null],
  ]);
});

test("shows the linked asset's name on a read item", async ({ orm }) => {
  const assetId = await seedAsset(orm, { name: "MacBook Air 13" });
  const itemId = await seedItem(orm, { reference: "I-1", assetId });

  const rows = await itemPort(orm).readRecordsByIds(SYSTEM, ITEM_TYPE, [itemId], ["assetName"]);

  expect(rows).toMatchObject([{ id: itemId, values: { assetName: "MacBook Air 13" } }]);
});

test("hands a module the linked asset's name when it reads an item", async ({ orm }) => {
  const assetId = await seedAsset(orm, { name: "MacBook Air 13" });
  const itemId = await seedItem(orm, { reference: "I-1", assetId });
  const { recordTypes } = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });

  const items = await recordsHandle(orm, withFormulaFields(recordTypes)).read(SYSTEM, ITEM_TYPE, [
    itemId,
  ]);

  expect(items.get(itemId)?.values.assetName).toBe("MacBook Air 13");
});

test("reads an item by an uppercase id and leaves a malformed id out", async ({ orm }) => {
  const itemId = await seedItem(orm, { reference: "I-1" });
  const records = recordsHandle(orm, withFormulaFields(itemRecordTypes(orm)));

  const items = await records.read(SYSTEM, ITEM_TYPE, [itemId.toUpperCase(), "not-a-uuid"]);

  expect([...items.keys()]).toEqual([itemId.toUpperCase()]);
});

test("refuses reading more than a thousand items at once", async ({ orm }) => {
  const records = recordsHandle(orm, withFormulaFields(itemRecordTypes(orm)));
  const ids = Array.from(
    { length: 1001 },
    (_, n) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`,
  );

  await expect(records.read(SYSTEM, ITEM_TYPE, ids)).rejects.toMatchObject({
    code: "INVALID_INPUT",
  });
});

test("shows no asset name to a reader who may not read the asset", async ({ orm }) => {
  const assetId = await seedAsset(orm, { name: "MacBook Air 13" });
  await seedItem(orm, { reference: "I-1", assetId });
  const reader = signedIn(orm, { employeeId: null, grants: [READ_ALL_ITEMS] });

  const page = await itemPort(orm).listRecords(reader, ITEM_TYPE, {});

  expect(page.edges.map(({ node }) => node.values.assetName)).toEqual([null]);
});

test("filters items by the linked asset's name", async ({ orm }) => {
  const laptop = await seedAsset(orm, { name: "MacBook Air 13" });
  const phone = await seedAsset(orm, { name: "Pixel 9" });
  await seedItem(orm, { reference: "I-1", assetId: laptop });
  const phoneItem = await seedItem(orm, { reference: "I-2", assetId: phone });

  const page = await itemPort(orm).listRecords(SYSTEM, ITEM_TYPE, {
    filter: [{ field: "assetName", contains: "pixel" }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([phoneItem]);
});

test("shows the asset's new name as soon as the asset is renamed", async ({ orm }) => {
  const assetId = await seedAsset(orm, { name: "MacBook Air 13" });
  await seedItem(orm, { reference: "I-1", assetId });
  const port = itemPort(orm);

  await orm
    .update(exampleAssets)
    .set({ name: "MacBook Air 15" })
    .where(eq(exampleAssets.id, assetId));

  const page = await port.listRecords(SYSTEM, ITEM_TYPE, {});
  expect(page.edges.map(({ node }) => node.values.assetName)).toEqual(["MacBook Air 15"]);
});

test("exports the linked asset's name", async ({ orm }) => {
  const assetId = await seedAsset(orm, { name: "MacBook Air 13" });
  await seedItem(orm, { reference: "I-1", assetId });

  const exported = await itemPort(orm).exportRecords(SYSTEM, ITEM_TYPE, {
    fields: ["reference", "assetName"],
  });

  expect(exported.text).toBe("\uFEFFReference,Asset name\r\nI-1,MacBook Air 13\r\n");
});

test("saves an item's other fields and drops its asset name", async ({ orm, seed }) => {
  const { records, asAdmin, transact } = await itemRecords(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1" });

  await transact((tx) =>
    records.saveFields(asAdmin(), tx, {
      recordType: ITEM_TYPE,
      recordId: itemId,
      values: { notes: "Charger missing", assetName: "Typed by hand" },
    }),
  );

  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([
    { notes: "Charger missing" },
  ]);
});

test("saves nothing when only the asset name is sent", async ({ orm, seed }) => {
  const { records, asAdmin, transact } = await itemRecords(orm, seed);
  const assetId = await seedAsset(orm, { name: "MacBook Air 13" });
  const itemId = await seedItem(orm, { reference: "I-1", assetId });

  await transact((tx) =>
    records.saveField(asAdmin(), tx, {
      recordType: ITEM_TYPE,
      recordId: itemId,
      field: "assetName",
      value: "Typed by hand",
    }),
  );

  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([{ assetId }]);
});

/** The record port service over the example module's types as the server wraps them. */
function itemPort(orm: Orm) {
  const { recordTypes } = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const registry = withFormulaFields(recordTypes);
  return createRecordPortService(registry, recordExportDependencies(orm, registry));
}

test("renaming an asset writes its history, which tells open pages to read it again", async ({
  orm,
  seed,
}) => {
  const { service, as, recordTypes } = assetPages(orm, seed);
  const assetId = await seedAsset(orm, { name: "Van 1" });

  await service.call(await as("acme.example.ASSET_MANAGER"), {
    action: "acme.example.renameAsset",
    values: { assetId, name: "Van 2" },
  });

  const history = await recordsHandle(orm, recordTypes).readHistory(
    SYSTEM,
    "acme.example.Asset",
    assetId,
    {},
  );
  expect(history.edges.map(({ node }) => node.changes)).toMatchObject([
    [{ field: "name", oldValue: "Van 1", newValue: "Van 2" }],
  ]);
});

function itemRecordTypes(orm: Orm) {
  return exampleModule.create({ orm, employees: employeesHandle(orm), records: recordsHandle(orm) })
    .recordTypes;
}
