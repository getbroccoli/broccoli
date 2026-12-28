import type { Grant } from "@getbroccoli/sdk/security";

import {
  expect,
  recordImporter,
  recordsHandle,
  seedAsset,
  test,
  testTransactor,
} from "#test/support";
import { exampleAssets, exampleItems } from "../db";

const ITEM_TYPE = "acme.example.Item";
const ITEM_OWNER = "acme.example.ITEM_OWNER";
const ASSET_MANAGER = "acme.example.ASSET_MANAGER";
const COORDINATOR = "acme.example.COORDINATOR";
const READ_PEOPLE: Grant = {
  key: "read-people",
  object: "employee",
  actions: ["read"],
  scope: "all",
};

test("shows two unknown assets as new once each, and approving creates them before the items that name them", async ({
  orm,
  seed,
}) => {
  const { imports, owner } = await recordImporter(orm, seed, [ITEM_OWNER, ASSET_MANAGER]);
  const sheet = "Reference,Asset\nItem 1,Drill\nItem 2,Ladder\nItem 3,Drill";

  const file = await imports.readFile(owner, ITEM_TYPE, bytes(sheet));
  const reviewed = await imports.review(owner, ITEM_TYPE, file);
  const result = await imports.create(owner, ITEM_TYPE, file);

  expect(reviewed.newRecords).toEqual([
    { field: "asset", title: "Drill", values: {} },
    { field: "asset", title: "Ladder", values: {} },
  ]);
  expect(reviewed.rows.flatMap(({ problems }) => problems)).toEqual([]);
  expect(result).toEqual({ created: 3, problems: [] });
  const assets = await orm.select().from(exampleAssets);
  expect(assets.map(({ name }) => name).sort()).toEqual(["Drill", "Ladder"]);
  const assetOf = Object.fromEntries(assets.map(({ id, name }) => [id, name]));
  const items = await orm.select().from(exampleItems).orderBy(exampleItems.reference);
  expect(items.map(({ assetId }) => assetOf[assetId!])).toEqual(["Drill", "Ladder", "Drill"]);
});

test("fills an item's asset with the asset whose name the cell holds exactly", async ({
  orm,
  seed,
}) => {
  const pumpId = await seedAsset(orm, { name: "Pump" });
  const { imports, owner } = await recordImporter(orm, seed, [ITEM_OWNER, ASSET_MANAGER]);
  const file = await imports.readFile(owner, ITEM_TYPE, bytes("Reference,Asset\nItem 1,Pump"));

  const reviewed = await imports.review(owner, ITEM_TYPE, file);

  expect(reviewed.rows.map(({ values, problems }) => ({ asset: values.asset, problems }))).toEqual([
    { asset: pumpId, problems: [] },
  ]);
  expect(reviewed.newRecords).toEqual([]);
});

test("reports an asset no name matches when the importer may not create assets", async ({
  orm,
  seed,
}) => {
  const { imports, owner } = await recordImporter(orm, seed, [ITEM_OWNER, COORDINATOR]);
  const file = await imports.readFile(owner, ITEM_TYPE, bytes("Reference,Asset\nItem 1,Drill"));

  const reviewed = await imports.review(owner, ITEM_TYPE, file);

  expect(reviewed.newRecords).toEqual([]);
  expect(reviewed.rows[0]!.problems).toEqual([
    { field: "asset", code: "LINKED_RECORD_NOT_FOUND", text: "Drill" },
  ]);
});

test("adds no asset for an importer who may create assets but not read them", async ({
  orm,
  seed,
}) => {
  await seedAsset(orm, { name: "Pump" });
  const createAssets: Grant = {
    key: "create-assets",
    object: "acme.example.asset",
    actions: ["create"],
    scope: "all",
  };
  const { imports, owner } = await recordImporter(orm, seed, ITEM_OWNER, {
    grants: [createAssets],
  });
  const file = await imports.readFile(owner, ITEM_TYPE, bytes("Reference,Asset\nItem 1,Pump"));

  const reviewed = await imports.review(owner, ITEM_TYPE, file);

  expect(reviewed.newRecords).toEqual([]);
  expect(reviewed.rows[0]!.problems).toMatchObject([
    { field: "asset", code: "LINKED_RECORD_NOT_FOUND" },
  ]);
});

test("finds no asset by its exact name for an importer who may not read assets", async ({
  orm,
  seed,
}) => {
  await seedAsset(orm, { name: "Pump" });
  const { imports, owner } = await recordImporter(orm, seed, ITEM_OWNER);
  const file = await imports.readFile(owner, ITEM_TYPE, bytes("Reference,Asset\nItem 1,Pump"));

  const reviewed = await imports.review(owner, ITEM_TYPE, file);

  expect(reviewed.rows[0]!.problems).toMatchObject([
    { field: "asset", code: "LINKED_RECORD_NOT_FOUND" },
  ]);
});

test("refuses an item whose coordinator names nobody", async ({ orm, seed }) => {
  const { owner, recordTypes } = await recordImporter(orm, seed, ITEM_OWNER);
  const values = { reference: "Item 1", coordinator: crypto.randomUUID() };

  const created = testTransactor(orm)((tx) =>
    recordsHandle(orm, recordTypes).create(owner, tx, { recordType: ITEM_TYPE, values }),
  );

  await expect(created).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "coordinator" }],
  });
});

test("fills an item's coordinator with the person whose work email the cell holds", async ({
  orm,
  seed,
}) => {
  const sam = await seed.employee({ email: "sam@example.com" });
  const { imports, owner } = await recordImporter(orm, seed, ITEM_OWNER, { grants: [READ_PEOPLE] });
  const sheet = "Reference,Coordinator\nItem 1,Sam@Example.com\nItem 2,nobody@example.com";
  const file = await imports.readFile(owner, ITEM_TYPE, bytes(sheet));

  const result = await imports.create(owner, ITEM_TYPE, file);

  expect(result).toMatchObject({
    created: 1,
    problems: [{ row: 3, problems: [{ field: "coordinator", code: "PERSON_NOT_FOUND" }] }],
  });
  const [item] = await orm.select().from(exampleItems);
  expect(item!.coordinatorId).toBe(sam.id);
});

test("finds nobody by work email for a person who may not read people", async ({ orm, seed }) => {
  await seed.employee({ email: "sam@example.com" });
  const { imports, owner } = await recordImporter(orm, seed, ITEM_OWNER);
  const file = await imports.readFile(
    owner,
    ITEM_TYPE,
    bytes("Reference,Coordinator\nItem 1,sam@example.com"),
  );

  const reviewed = await imports.review(owner, ITEM_TYPE, file);

  expect(reviewed.rows[0]!.problems).toMatchObject([
    { field: "coordinator", code: "PERSON_NOT_FOUND" },
  ]);
});

test("leaves out the items whose new asset the module refuses, saying why", async ({
  orm,
  seed,
}) => {
  const { imports, owner } = await recordImporter(orm, seed, [ITEM_OWNER, ASSET_MANAGER]);
  const long = "A".repeat(101);
  const sheet = `Reference,Asset\nItem 1,${long}\nItem 2,${long}\nItem 3,Drill`;
  const file = await imports.readFile(owner, ITEM_TYPE, bytes(sheet));

  const result = await imports.create(owner, ITEM_TYPE, file);

  expect(result.created).toBe(1);
  expect(result.problems.map(({ row, problems }) => ({ row, problems }))).toMatchObject([
    { row: 2, problems: [{ field: "asset", code: "LINKED_RECORD_REFUSED" }] },
    { row: 3, problems: [{ field: "asset", code: "LINKED_RECORD_REFUSED" }] },
  ]);
  const assets = await orm.select().from(exampleAssets);
  expect(assets.map(({ name }) => name)).toEqual(["Drill"]);
});

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
