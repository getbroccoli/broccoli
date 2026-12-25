import { expect, inventory, test, testTransactor } from "#test/support";
import { inventoryCategories, inventoryModels } from "../db";
import { CATEGORY, SEEDED_CATEGORIES } from "../domain";

const ASSET_TYPE = "inventory.Asset";
const CATEGORY_TYPE = "inventory.Category";
const BOTH = [{ field: "active", inJson: [true, false] }];
const INACTIVE = "This category is inactive: choose another.";

/** The id a page action returned, which the type leaves open. */
function idOf(row: Readonly<Record<string, string | number | boolean | null>> | null): string {
  const id = row?.id;
  if (typeof id !== "string") throw new Error("The action returned no id.");
  return id;
}

test("seeds eight categories in order, each active", async ({ orm, seed }) => {
  const { as, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");

  const page = await ports.listRecords(manager, CATEGORY_TYPE, {});

  expect(page.edges.map(({ node }) => node.title)).toEqual(
    SEEDED_CATEGORIES.map(({ name }) => name),
  );
  expect(page.edges.map(({ node }) => node.id)).toEqual(SEEDED_CATEGORIES.map(({ id }) => id));
  page.edges.forEach(({ node }, index) => {
    expect(node.values).toMatchObject({ active: true, position: index + 1 });
  });
});

test("renaming Vehicle to Company car shows on every vehicle asset and model", async ({
  orm,
  seed,
}) => {
  const { call, asAdmin, ports } = await inventory(orm, seed);
  const admin = await asAdmin();
  const van = await call(admin, "inventory.addModel", {
    name: "Transit",
    category: CATEGORY.VEHICLE,
  });
  const bike = await call(admin, "inventory.addModel", {
    name: "Cargo bike",
    category: CATEGORY.VEHICLE,
  });
  const vanAsset = await call(admin, "inventory.addAsset", { model: van!.id });
  const bikeAsset = await call(admin, "inventory.addAsset", { model: bike!.id });

  await call(admin, "inventory.changeCategory", {
    categoryId: CATEGORY.VEHICLE,
    name: "Company car",
    active: true,
  });

  const assets = await ports.readRecordsByIds(admin, "inventory.Asset", [
    idOf(vanAsset),
    idOf(bikeAsset),
  ]);
  const models = await ports.readRecordsByIds(admin, "inventory.Model", [idOf(van), idOf(bike)]);
  const [category] = await ports.readRecordsByIds(admin, CATEGORY_TYPE, [CATEGORY.VEHICLE]);
  const found = await ports.listRecords(admin, CATEGORY_TYPE, { titleContains: "Company" });

  expect(assets.map((asset) => asset.values.category)).toEqual([
    CATEGORY.VEHICLE,
    CATEGORY.VEHICLE,
  ]);
  expect(models.map((model) => model.values.category)).toEqual([
    CATEGORY.VEHICLE,
    CATEGORY.VEHICLE,
  ]);
  expect(category).toMatchObject({ title: "Company car", values: { name: "Company car" } });
  expect(found.edges.map(({ node }) => node.title)).toEqual(["Company car"]);
});

test("moves a category up, leaves the first where it is, and adds the next one last", async ({
  orm,
  seed,
}) => {
  const { call, asAdmin, ports } = await inventory(orm, seed);
  const admin = await asAdmin();
  const before = await titles(ports, admin);

  await call(admin, "inventory.moveCategory", {
    categoryId: CATEGORY.ELECTRONIC_DEVICE,
    direction: "UP",
  });
  expect(await titles(ports, admin)).toEqual(before);

  await call(admin, "inventory.moveCategory", { categoryId: CATEGORY.VEHICLE, direction: "UP" });
  const moved = await titles(ports, admin);
  expect(moved.indexOf("Vehicle")).toBeLessThan(moved.indexOf("Uniform and workwear"));

  await call(admin, "inventory.addCategory", { name: "Lab equipment" });
  expect(await titles(ports, admin)).toEqual([...moved, "Lab equipment"]);
});

test("moves a category past one that shares its position", async ({ orm, seed }) => {
  const { call, asAdmin, ports } = await inventory(orm, seed);
  const admin = await asAdmin();
  const position = SEEDED_CATEGORIES.length + 1;
  await orm.insert(inventoryCategories).values([
    { id: "0197a000-0000-7000-8000-000000000001", name: "Badges", position },
    { id: "0197a000-0000-7000-8000-000000000002", name: "Keys", position },
  ]);
  const page = await ports.listRecords(admin, CATEGORY_TYPE, { filter: BOTH });

  await call(admin, "inventory.moveCategory", {
    categoryId: page.edges.at(-1)!.node.id,
    direction: "UP",
  });

  expect((await titles(ports, admin)).slice(-2)).toEqual(["Keys", "Badges"]);
});

test("adds a trimmed category and lets a model use it", async ({ orm, seed }) => {
  const { call, asAdmin, ports } = await inventory(orm, seed);
  const admin = await asAdmin();

  const added = await call(admin, "inventory.addCategory", { name: " Lab equipment " });
  const page = await ports.listRecords(admin, CATEGORY_TYPE, { filter: BOTH });
  const row = page.edges.at(-1)!.node;

  expect(added).toMatchObject({ categoryId: row.id });
  expect(row).toMatchObject({
    title: "Lab equipment",
    values: { name: "Lab equipment", active: true, position: SEEDED_CATEGORIES.length + 1 },
  });
  const model = await call(admin, "inventory.addModel", {
    name: "Oscilloscope",
    category: row.id,
  });
  expect(typeof model?.id).toBe("string");
});

test("hides an inactive category, keeps its assets, and refuses it for a model", async ({
  orm,
  seed,
}) => {
  const { call, asAdmin, as, ports, records } = await inventory(orm, seed);
  const admin = await asAdmin();
  const manager = await as("inventory.MANAGER");
  const model = await call(manager, "inventory.addModel", {
    name: "Transit",
    category: CATEGORY.VEHICLE,
  });
  const other = await call(manager, "inventory.addModel", {
    name: "Desk",
    category: CATEGORY.OTHER,
  });
  const asset = await call(manager, "inventory.addAsset", { model: model!.id });

  await call(admin, "inventory.changeCategory", {
    categoryId: CATEGORY.VEHICLE,
    name: "Vehicle",
    active: false,
  });

  const [kept] = await ports.readRecordsByIds(manager, "inventory.Asset", [idOf(asset)]);
  const [category] = await ports.readRecordsByIds(manager, CATEGORY_TYPE, [CATEGORY.VEHICLE]);
  const open = await ports.listRecords(manager, CATEGORY_TYPE, {});
  const filtered = await ports.listRecords(manager, CATEGORY_TYPE, { filter: BOTH });
  expect(kept!.values.category).toBe(CATEGORY.VEHICLE);
  expect(category).toMatchObject({ title: "Vehicle", values: { active: false } });
  expect(open.edges.map(({ node }) => node.title)).not.toContain("Vehicle");
  expect(filtered.edges.map(({ node }) => node.title)).toContain("Vehicle");

  await expect(
    call(manager, "inventory.addModel", { name: "Bike", category: CATEGORY.VEHICLE }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: INACTIVE,
    fieldErrors: [{ field: "category", message: INACTIVE }],
  });
  const save = testTransactor(orm)((tx) =>
    records.saveField(manager, tx, {
      recordType: "inventory.Model",
      recordId: idOf(other),
      field: "category",
      value: CATEGORY.VEHICLE,
    }),
  );
  await expect(save).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: INACTIVE,
    fieldErrors: [{ field: "category" }],
  });
  const [still] = await ports.readRecordsByIds(manager, "inventory.Model", [idOf(other)]);
  expect(still!.values.category).toBe(CATEGORY.OTHER);
});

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

  const refused = [{ field: "model", code: "LINKED_RECORD_REFUSED", text: INACTIVE }];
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
  const { call, asAdmin, as, imports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const model = await call(manager, "inventory.addModel", {
    name: "Phone",
    category: CATEGORY.ELECTRONIC_DEVICE,
  });
  await call(manager, "inventory.addAsset", { model: model!.id, tag: "TAKEN" });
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

test("offers a category again once it is active", async ({ orm, seed }) => {
  const { call, asAdmin, as, ports } = await inventory(orm, seed);
  const admin = await asAdmin();
  const manager = await as("inventory.MANAGER");
  await call(admin, "inventory.changeCategory", {
    categoryId: CATEGORY.VEHICLE,
    name: "Vehicle",
    active: false,
  });

  await call(admin, "inventory.changeCategory", {
    categoryId: CATEGORY.VEHICLE,
    name: "Vehicle",
    active: true,
  });

  const open = await ports.listRecords(manager, CATEGORY_TYPE, {});
  expect(open.edges.map(({ node }) => node.title)).toContain("Vehicle");
  const again = await call(manager, "inventory.addModel", {
    name: "Van",
    category: CATEGORY.VEHICLE,
  });
  expect(typeof again?.id).toBe("string");
});

test("only a holder of Manage categories changes categories", async ({ orm, seed }) => {
  const { call, as, asAdmin, holding, ports } = await inventory(orm, seed);
  const admin = await asAdmin();
  const manager = await as("inventory.MANAGER");
  const employee = await as("EMPLOYEE");
  const allowed = await holding(["inventory.MANAGE_CATEGORIES"]);
  const change = {
    categoryId: CATEGORY.OTHER,
    name: "Other",
    active: true,
  };

  const added = await call(admin, "inventory.addCategory", { name: "Tools" });
  expect(typeof added?.categoryId).toBe("string");
  await expect(call(allowed, "inventory.changeCategory", change)).resolves.toBeDefined();
  await expect(
    call(allowed, "inventory.moveCategory", { categoryId: CATEGORY.OTHER, direction: "DOWN" }),
  ).resolves.toBeDefined();
  for (const ctx of [manager, employee]) {
    await expect(call(ctx, "inventory.addCategory", { name: "Tools" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(call(ctx, "inventory.changeCategory", change)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      call(ctx, "inventory.moveCategory", { categoryId: CATEGORY.OTHER, direction: "UP" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  }

  const hidden = await ports.listRecords(manager, CATEGORY_TYPE, {});
  const shown = await ports.listRecords(admin, CATEGORY_TYPE, {});
  expect(hidden.edges[0]!.node.values.assets).toBeNull();
  expect(typeof shown.edges[0]!.node.values.assets).toBe("number");
});

test("there is no action that deletes a category", async ({ orm, seed }) => {
  const { call, asAdmin, ports } = await inventory(orm, seed);
  const admin = await asAdmin();

  await expect(
    call(admin, "inventory.deleteCategory", { categoryId: CATEGORY.OTHER }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  const page = await ports.listRecords(admin, CATEGORY_TYPE, { filter: BOTH });
  expect(page.edges.map(({ node }) => node.id)).toContain(CATEGORY.OTHER);
});

async function titles(
  ports: Awaited<ReturnType<typeof inventory>>["ports"],
  ctx: Awaited<ReturnType<Awaited<ReturnType<typeof inventory>>["asAdmin"]>>,
) {
  const page = await ports.listRecords(ctx, CATEGORY_TYPE, { filter: BOTH });
  return page.edges.map(({ node }) => node.title);
}

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
