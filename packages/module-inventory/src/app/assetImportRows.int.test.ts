import { expect, inventory, test } from "#test/support";
import { inventoryAssets, inventoryModels } from "../db";
import { CATEGORY } from "../domain";

const ASSET_TYPE = "inventory.Asset";

test("creates a missing model once, from the first row, and links both assets to it", async ({
  orm,
  seed,
}) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const sheet = ["Model,Model manufacturer", "Dell XPS 15,Dell", "Dell XPS 15,HP"].join("\n");

  const file = await imports.readFile(manager, ASSET_TYPE, bytes(sheet));
  const reviewed = await imports.review(manager, ASSET_TYPE, file);
  const result = await imports.create(manager, ASSET_TYPE, file);

  expect(reviewed.newRecords).toEqual([
    { field: "model", title: "Dell XPS 15", values: { manufacturer: "Dell" } },
  ]);
  expect(result).toEqual({ created: 2, problems: [] });
  const models = await orm.select().from(inventoryModels);
  expect(models).toEqual([expect.objectContaining({ name: "Dell XPS 15", manufacturer: "Dell" })]);
  const assets = await orm.select().from(inventoryAssets);
  expect(assets.map(({ modelId }) => modelId)).toEqual([models[0]!.id, models[0]!.id]);
});

test("files a model under Other when its category cell is blank", async ({ orm, seed }) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const sheet = "Model,Model category\nWidget,";

  const file = await imports.readFile(manager, ASSET_TYPE, bytes(sheet));
  const result = await imports.create(manager, ASSET_TYPE, file);

  expect(result).toEqual({ created: 1, problems: [] });
  const [model] = await orm.select().from(inventoryModels);
  expect(model).toMatchObject({ name: "Widget", categoryId: CATEGORY.OTHER });
});

test("matches a model category by its exact name", async ({ orm, seed }) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const sheet = "Model,Model category\nWidget,Electronic device";

  const file = await imports.readFile(manager, ASSET_TYPE, bytes(sheet));
  const reviewed = await imports.review(manager, ASSET_TYPE, file);
  await imports.create(manager, ASSET_TYPE, file);

  expect(reviewed.newRecords).toEqual([
    {
      field: "model",
      title: "Widget",
      values: { category: CATEGORY.ELECTRONIC_DEVICE },
    },
  ]);
  const [model] = await orm.select().from(inventoryModels);
  expect(model!.categoryId).toBe(CATEGORY.ELECTRONIC_DEVICE);
});

test("skips a row whose model category names nothing", async ({ orm, seed }) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const sheet = ["Model,Model category", "Widget,Spaceship", "Phone,Electronic device"].join("\n");

  const file = await imports.readFile(manager, ASSET_TYPE, bytes(sheet));
  const reviewed = await imports.review(manager, ASSET_TYPE, file);
  const result = await imports.create(manager, ASSET_TYPE, file);

  expect(reviewed.rows[0]!.problems).toEqual([
    { field: "model.category", code: "LINKED_RECORD_NOT_FOUND", text: "Spaceship" },
  ]);
  expect(result).toMatchObject({ created: 1, problems: [{ row: 2 }] });
  const assets = await orm.select().from(inventoryAssets);
  expect(assets).toHaveLength(1);
  expect(await orm.select().from(inventoryModels)).toEqual([
    expect.objectContaining({ name: "Phone" }),
  ]);
});

test("a blank tag takes the next number and skips a tag typed earlier in the file", async ({
  orm,
  seed,
}) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const sheet = "Model,Tag\nLaptop,00001\nLaptop,";

  await imports.create(
    manager,
    ASSET_TYPE,
    await imports.readFile(manager, ASSET_TYPE, bytes(sheet)),
  );

  const assets = await orm.select().from(inventoryAssets);
  expect(assets.map(({ tag }) => tag).sort()).toEqual(["00001", "00002"]);
});

test("leaves a taken tag as a problem and creates the other rows", async ({ orm, seed }) => {
  const { create, imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const model = await create(manager, "inventory.Model", {
    name: "Laptop",
    category: CATEGORY.OTHER,
  });
  await create(manager, "inventory.Asset", { model: model.id, tag: "00042" });
  const sheet = "Model,Tag\nLaptop,00042\nLaptop,LAP-9";

  const result = await imports.create(
    manager,
    ASSET_TYPE,
    await imports.readFile(manager, ASSET_TYPE, bytes(sheet)),
  );

  expect(result).toMatchObject({
    created: 1,
    problems: [
      { row: 2, problems: [{ field: "tag", code: "RECORD_REFUSED", text: "Tag 00042 is taken." }] },
    ],
  });
  const assets = await orm.select().from(inventoryAssets);
  expect(assets.map(({ tag }) => tag).sort()).toEqual(["00042", "LAP-9"]);
});

test("the review refuses a tag in use or used twice in the file, in any case, and its model is not added", async ({
  orm,
  seed,
}) => {
  const { addAsset, imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  await addAsset(manager, { name: "Laptop", tag: "BR-42" });
  const sheet = "Model,Tag\nNew phone,br-42\nLaptop,LAP-9\nNew tablet,lap-9";
  const file = await imports.readFile(manager, ASSET_TYPE, bytes(sheet));

  const reviewed = await imports.review(manager, ASSET_TYPE, file);
  const result = await imports.create(manager, ASSET_TYPE, file);

  const taken = { field: "tag", code: "RECORD_REFUSED", text: "Tag br-42 is taken." };
  const twice = { field: "tag", code: "RECORD_REFUSED", text: "Tag lap-9 is in this file twice." };
  expect(reviewed.newRecords).toEqual([]);
  expect(reviewed.rows.map(({ problems }) => problems)).toEqual([[taken], [], [twice]]);
  expect(result).toMatchObject({ created: 1, problems: [{ row: 2 }, { row: 4 }] });
  expect((await orm.select().from(inventoryModels)).map(({ name }) => name)).toEqual(["Laptop"]);
});

test("the review refuses a serial number used twice for one model", async ({ orm, seed }) => {
  const { create, imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  await create(manager, "inventory.Model", { name: "MacBook Pro 14" });
  const sheet = "Model,Serial number\nMacBook Pro 14,C02XK1\nMacBook Pro 14,C02XK1";

  const file = await imports.readFile(manager, ASSET_TYPE, bytes(sheet));
  const reviewed = await imports.review(manager, ASSET_TYPE, file);

  const text = "Serial number C02XK1 is in this file twice for this model.";
  expect(reviewed.rows.map(({ problems }) => problems)).toEqual([
    [],
    [{ field: "serialNumber", code: "RECORD_REFUSED", text }],
  ]);
});

test("the review refuses a serial number longer than New asset takes", async ({ orm, seed }) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const sheet = `Model,Serial number\nMacBook Pro 14,${"x".repeat(201)}`;

  const file = await imports.readFile(manager, ASSET_TYPE, bytes(sheet));
  const reviewed = await imports.review(manager, ASSET_TYPE, file);

  const text = "Serial number can have at most 200 characters.";
  expect(reviewed.rows[0]!.problems).toMatchObject([{ field: "serialNumber", text }]);
});

test("a row refused while it is created leaves no model, and the next row adds it", async ({
  orm,
  seed,
}) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  // The blank tag counts to 00001, which the next row typed.
  const sheet = ["Model,Tag", "New phone,", "New tablet,00001", "New phone,LAP-1"].join("\n");
  const file = await imports.readFile(manager, ASSET_TYPE, bytes(sheet));

  const result = await imports.create(manager, ASSET_TYPE, file);

  expect(result).toMatchObject({ created: 2, problems: [{ row: 3 }] });
  const models = await orm.select().from(inventoryModels);
  expect(models.map(({ name }) => name)).toEqual(["New phone"]);
  const assets = await orm.select().from(inventoryAssets);
  expect(assets.map(({ modelId }) => modelId)).toEqual([models[0]!.id, models[0]!.id]);
});

test("pads a tag of up to four digits and keeps any other tag", async ({ orm, seed }) => {
  const { imports, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const sheet = "Model,Tag\nLaptop,42\nLaptop,LAP-7";

  await imports.create(
    manager,
    ASSET_TYPE,
    await imports.readFile(manager, ASSET_TYPE, bytes(sheet)),
  );

  const assets = await orm.select().from(inventoryAssets);
  expect(assets.map(({ tag }) => tag).sort()).toEqual(["00042", "LAP-7"]);
});

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
