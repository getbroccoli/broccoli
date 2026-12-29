import {
  createRecordHistoryReaderService,
  expect,
  handOut,
  inventory,
  SYSTEM,
  test,
} from "#test/support";
import { CATEGORY } from "../domain";

test("sends an asset to repair and back to stock, with a history line each", async ({
  orm,
  seed,
}) => {
  const { as, addAsset, call, ports, registry } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const asset = await addAsset(manager);

  await call(manager, "inventory.setAssetStatus", { assetId: asset.id, status: "IN_REPAIR" });
  await call(manager, "inventory.setAssetStatus", { assetId: asset.id, status: "IN_STOCK" });

  const [row] = await ports.readRecordsByIds(manager, "inventory.Asset", [asset.id]);
  expect(row!.values.status).toBe("IN_STOCK");
  const history = await createRecordHistoryReaderService(orm, registry).readHistory(
    SYSTEM,
    "inventory.Asset",
    asset.id,
    {},
  );
  expect(history.edges.map(({ node }) => node.changes)).toMatchObject([
    [{ field: "status", oldValue: "IN_REPAIR", newValue: "IN_STOCK" }],
    [{ field: "status", oldValue: "IN_STOCK", newValue: "IN_REPAIR" }],
    expect.arrayContaining([
      expect.objectContaining({ field: "tag", oldValue: null, newValue: asset.tag }),
    ]),
  ]);
});

test("refuses Assigned, and any change to an assigned asset", async ({ orm, seed }) => {
  const { as, addAsset, call } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const stock = await addAsset(manager);
  const held = await addAsset(manager, { name: "Phone" });
  await handOut(orm, held.id, (await seed.employee()).id);

  await expect(
    call(manager, "inventory.setAssetStatus", { assetId: stock.id, status: "ASSIGNED" }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  // The page hides Set status on an assigned asset, so the server refuses it before the domain does.
  await expect(
    call(manager, "inventory.setAssetStatus", { assetId: held.id, status: "LOST" }),
  ).rejects.toThrow("This action isn't available");
});

test("deletes an asset nobody has held, and refuses one with holders", async ({ orm, seed }) => {
  const { as, addAsset, call, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const unused = await addAsset(manager);
  const held = await addAsset(manager, { name: "Phone" });
  await handOut(orm, held.id, (await seed.employee()).id);
  await call(manager, "inventory.takeBack", { assetId: held.id, outcome: "LOST" });

  await call(manager, "inventory.deleteAsset", { assetId: unused.id });

  expect(await ports.readRecordsByIds(manager, "inventory.Asset", [unused.id])).toEqual([]);
  await expect(call(manager, "inventory.deleteAsset", { assetId: held.id })).rejects.toMatchObject({
    code: "CONFLICT",
    message: "This asset has been handed out before, so it can't be deleted. Retire it instead.",
  });
});

test("refuses to delete an asset while it is handed out", async ({ orm, seed }) => {
  const { as, addAsset, call, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const held = await addAsset(manager);
  await handOut(orm, held.id, (await seed.employee()).id);

  await expect(call(manager, "inventory.deleteAsset", { assetId: held.id })).rejects.toThrow(
    "This action isn't available",
  );

  expect(await ports.readRecordsByIds(manager, "inventory.Asset", [held.id])).toHaveLength(1);
});

test("moves a stock asset, and says why an assigned one has no location", async ({ orm, seed }) => {
  const { as, addAsset, call, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const { id: location } = await seed.location("London office");
  const stock = await addAsset(manager);
  const held = await addAsset(manager, { name: "Phone" });
  await handOut(orm, held.id, (await seed.employee()).id);

  await call(manager, "inventory.setAssetLocation", { assetId: stock.id, location });

  const [row] = await ports.readRecordsByIds(manager, "inventory.Asset", [stock.id]);
  expect(row!.values.location).toBe(location);
  const message = "This asset is handed out. Take it back to set its location.";
  await expect(
    call(manager, "inventory.setAssetLocation", { assetId: held.id, location }),
  ).rejects.toMatchObject({
    message,
    fieldErrors: [{ field: "location", message }],
  });
});

test("deletes a model without assets, and refuses one with assets", async ({ orm, seed }) => {
  const { as, call, create } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const empty = await create(manager, "inventory.Model", {
    name: "Desk",
    category: CATEGORY.FURNITURE,
  });
  const used = await create(manager, "inventory.Model", {
    name: "Chair",
    category: CATEGORY.FURNITURE,
  });
  await create(manager, "inventory.Asset", { model: used.id });

  await call(manager, "inventory.deleteModel", { modelId: empty.id });

  await expect(call(manager, "inventory.deleteModel", { modelId: used.id })).rejects.toMatchObject({
    code: "CONFLICT",
    message: "This model has assets, so it can't be deleted. Move them to another model first.",
  });
});

test("an employee may not add, change or delete assets", async ({ orm, seed }) => {
  const { as, addAsset, call, create } = await inventory(orm, seed);
  const asset = await addAsset(await as("inventory.MANAGER"));
  const employee = await as("EMPLOYEE");

  await expect(
    create(employee, "inventory.Model", { name: "Desk", category: CATEGORY.FURNITURE }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  for (const [action, values] of [
    ["inventory.setAssetTag", { assetId: asset.id, tag: "X" }],
    ["inventory.setAssetStatus", { assetId: asset.id, status: "LOST" }],
    ["inventory.deleteAsset", { assetId: asset.id }],
  ] as const) {
    await expect(call(employee, action, values)).rejects.toMatchObject({
      code: expect.stringMatching(/^(FORBIDDEN|NOT_FOUND)$/) as unknown,
    });
  }
});
