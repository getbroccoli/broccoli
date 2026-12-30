import { expect, inventory, test } from "#test/support";
import { inventoryModels } from "../db";
import { CATEGORY } from "../domain";

const ASSET_TYPE = "inventory.Asset";
const NEEDS_CATEGORY = "This model needs a category. Choose one in Models.";

test("an import names an inactive category as missing and refuses Other when it is inactive", async ({
  orm,
  seed,
}) => {
  const { call, asAdmin, as, imports } = await inventory(orm, seed);
  const admin = await asAdmin();
  const manager = await as("inventory.MANAGER");
  await call(admin, "inventory.changeCategory", {
    categoryId: CATEGORY.VEHICLE,
    name: "Vehicle",
    active: false,
  });
  const named = ["Model,Model category", "Van,Vehicle", "Phone,Electronic device"].join("\n");

  const namedFile = await imports.readFile(manager, ASSET_TYPE, bytes(named));
  const namedResult = await imports.create(manager, ASSET_TYPE, namedFile);

  expect(namedResult.created).toBe(1);
  expect(namedResult.problems).toEqual([
    expect.objectContaining({
      problems: [{ field: "model.category", code: "LINKED_RECORD_NOT_FOUND", text: "Vehicle" }],
    }),
  ]);

  await call(admin, "inventory.changeCategory", {
    categoryId: CATEGORY.OTHER,
    name: "Other",
    active: false,
  });
  const blank = "Model,Model category\nWidget,";
  const blankFile = await imports.readFile(manager, ASSET_TYPE, bytes(blank));
  const blankReview = await imports.review(manager, ASSET_TYPE, blankFile);
  const blankResult = await imports.create(manager, ASSET_TYPE, blankFile);

  const refused = [{ field: "model", code: "LINKED_RECORD_REFUSED", text: NEEDS_CATEGORY }];
  expect(blankReview.newRecords).toEqual([]);
  expect(blankReview.rows.map(({ problems }) => problems)).toEqual([refused]);
  expect(blankResult.created).toBe(0);
  expect(blankResult.problems[0]?.problems).toEqual(refused);
  expect(await orm.select().from(inventoryModels)).toEqual([
    expect.objectContaining({ name: "Phone", categoryId: CATEGORY.ELECTRONIC_DEVICE }),
  ]);
});

test("an import checks a new model with the row that will add it, not one already refused", async ({
  orm,
  seed,
}) => {
  const { call, create, asAdmin, as, imports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const model = await create(manager, "inventory.Model", {
    name: "Phone",
    category: CATEGORY.ELECTRONIC_DEVICE,
  });
  await create(manager, "inventory.Asset", { model: model.id, tag: "TAKEN" });
  await call(await asAdmin(), "inventory.changeCategory", {
    categoryId: CATEGORY.OTHER,
    active: false,
  });
  const sheet = "Model,Model category,Tag\nDesk,,TAKEN\nDesk,Furniture,FREE";
  const file = await imports.readFile(manager, ASSET_TYPE, bytes(sheet));

  const reviewed = await imports.review(manager, ASSET_TYPE, file);

  expect(reviewed.rows.map(({ problems }) => problems)).toEqual([
    [expect.objectContaining({ field: "tag" })],
    [],
  ]);
});

test("an import finds a model whose name differs only in letter case, and adds a new one once", async ({
  orm,
  seed,
}) => {
  const { create, as, imports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  await create(manager, "inventory.Model", {
    name: "Phone",
    category: CATEGORY.ELECTRONIC_DEVICE,
  });
  const file = await imports.readFile(manager, ASSET_TYPE, bytes("Model\nPHONE\nDesk\ndesk"));

  const result = await imports.create(manager, ASSET_TYPE, file);

  expect(result.created).toBe(3);
  const models = await orm.select({ name: inventoryModels.name }).from(inventoryModels);
  expect(models.map(({ name }) => name).sort()).toEqual(["Desk", "Phone"]);
});

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
