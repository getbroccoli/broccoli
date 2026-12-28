import { isFieldShown } from "@getbroccoli/sdk/customFields";

import { expect, inventory, test, testTransactor } from "#test/support";
import { inventoryCategories } from "../db";
import { CATEGORY, SEEDED_CATEGORIES } from "../domain";

test("a Ford Transit Custom van gets tag 00001 and shows the vehicle fields", async ({
  orm,
  seed,
}) => {
  const { create, as, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const model = await create(manager, "inventory.Model", {
    name: "Ford Transit Custom",
    manufacturer: "Ford",
    category: CATEGORY.VEHICLE,
  });

  const asset = await create(manager, "inventory.Asset", { model: model.id });

  expect(asset.values).toMatchObject({ tag: "00001" });
  const [row] = await ports.readRecordsByIds(manager, "inventory.Asset", [asset.id]);
  expect(row).toMatchObject({
    title: "Ford Transit Custom · 00001",
    values: { category: CATEGORY.VEHICLE, status: "IN_STOCK" },
  });
  const shown = await shownFields(ports, manager, row!.values);
  expect(shown).toEqual(expect.arrayContaining(["inventory.vin", "inventory.registration"]));
  expect(shown).not.toContain("inventory.operatingSystem");
});

test("each seeded category shows only its own asset fields", async ({ orm, seed }) => {
  const { create, as, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const expected: Record<string, string[]> = {
    [CATEGORY.ELECTRONIC_DEVICE]: ["inventory.operatingSystem"],
    [CATEGORY.VEHICLE]: [
      "inventory.vin",
      "inventory.registration",
      "inventory.modelYear",
      "inventory.fuel",
      "inventory.insurer",
      "inventory.insurerContact",
      "inventory.policyNumber",
    ],
    [CATEGORY.UNIFORM_AND_WORKWEAR]: ["inventory.uniformType", "inventory.size"],
    [CATEGORY.SOFTWARE_LICENCE]: ["inventory.version", "inventory.link"],
  };

  for (const { id: category } of SEEDED_CATEGORIES) {
    const model = await create(manager, "inventory.Model", {
      name: `Model ${category}`,
      category,
    });
    const asset = await create(manager, "inventory.Asset", { model: model.id });
    const [row] = await ports.readRecordsByIds(manager, "inventory.Asset", [asset.id]);
    expect(await shownFields(ports, manager, row!.values)).toEqual(expected[category] ?? []);
  }
});

test("seeds eight categories with fixed ids", async ({ orm }) => {
  const rows = await orm.select().from(inventoryCategories);

  expect(rows.map(({ id, name }) => ({ id, name }))).toEqual(
    expect.arrayContaining([...SEEDED_CATEGORIES]),
  );
  expect(rows).toHaveLength(SEEDED_CATEGORIES.length);
});

test("numbers tags in turn and skips one already taken", async ({ orm, seed }) => {
  const { create, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const model = await create(manager, "inventory.Model", {
    name: "Laptop",
    category: CATEGORY.OTHER,
  });

  await create(manager, "inventory.Asset", { model: model.id, tag: " 00002 " });
  const first = await create(manager, "inventory.Asset", { model: model.id });
  const second = await create(manager, "inventory.Asset", { model: model.id });

  expect([first.values.tag, second.values.tag]).toEqual(["00001", "00003"]);
});

test.for([
  { minor: "189900", currency: "ZZZ" },
  { minor: "99999999999999999999", currency: "GBP" },
  { minor: "-100", currency: "GBP" },
])(
  "refuses a purchase price that isn't zero or more in a known currency: $minor $currency",
  async (price, { orm, seed }) => {
    const { as, addAsset } = await inventory(orm, seed);
    const manager = await as("inventory.MANAGER");

    await expect(addAsset(manager, { purchasePrice: price })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
  },
);

test("refuses a negative purchase price on an asset's page and keeps the old one", async ({
  orm,
  seed,
}) => {
  const { as, addAsset, ports, records } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const asset = await addAsset(manager, { purchasePrice: { minor: "189900", currency: "GBP" } });

  const save = testTransactor(orm)((tx) =>
    records.saveField(manager, tx, {
      recordType: "inventory.Asset",
      recordId: asset.id,
      field: "purchasePrice",
      value: { minor: "-100", currency: "GBP" },
    }),
  );

  await expect(save).rejects.toMatchObject({ code: "INVALID_INPUT" });
  const [row] = await ports.readRecordsByIds(manager, "inventory.Asset", [asset.id]);
  expect(row!.values.purchasePrice).toEqual({ minor: "189900", currency: "GBP" });
});

test("an add that fails takes no number", async ({ orm, seed }) => {
  const { create, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const model = await create(manager, "inventory.Model", {
    name: "Laptop",
    category: CATEGORY.OTHER,
  });
  const missingLocation = "0193f1c4-0000-7000-8000-000000000000";

  await expect(
    create(manager, "inventory.Asset", { model: model.id, location: missingLocation }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  const asset = await create(manager, "inventory.Asset", { model: model.id });

  expect(asset.values.tag).toBe("00001");
});

test("refuses a tag another asset holds in any case, when adding and when changing it", async ({
  orm,
  seed,
}) => {
  const { call, create, as } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const model = await create(manager, "inventory.Model", {
    name: "Laptop",
    category: CATEGORY.OTHER,
  });
  await create(manager, "inventory.Asset", { model: model.id, tag: "Lap-42" });
  const other = await create(manager, "inventory.Asset", { model: model.id, tag: "00043" });
  const taken = {
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "tag", code: "taken", message: "Tag LAP-42 is taken." }],
  };

  await expect(
    create(manager, "inventory.Asset", { model: model.id, tag: "LAP-42" }),
  ).rejects.toMatchObject(taken);
  await expect(
    call(manager, "inventory.setAssetTag", { assetId: other.id, tag: "LAP-42" }),
  ).rejects.toMatchObject(taken);
});

test("a new tag retitles the asset", async ({ orm, seed }) => {
  const { call, create, as, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const model = await create(manager, "inventory.Model", {
    name: "Laptop",
    category: CATEGORY.OTHER,
  });
  const asset = await create(manager, "inventory.Asset", { model: model.id });

  await call(manager, "inventory.setAssetTag", { assetId: asset.id, tag: "LAP-7" });

  const [row] = await ports.readRecordsByIds(manager, "inventory.Asset", [asset.id]);
  expect(row).toMatchObject({ title: "Laptop · LAP-7", values: { tag: "LAP-7" } });
});

test("an empty tag is refused and the asset keeps its tag", async ({ orm, seed }) => {
  const { call, create, as, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const model = await create(manager, "inventory.Model", {
    name: "Laptop",
    category: CATEGORY.OTHER,
  });
  const asset = await create(manager, "inventory.Asset", { model: model.id, tag: "LAP-7" });

  for (const tag of ["", null]) {
    await expect(
      call(manager, "inventory.setAssetTag", { assetId: asset.id, tag }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: "Tag can't be empty.",
      fieldErrors: [{ field: "tag", code: "invalid", message: "Tag can't be empty." }],
    });
  }

  const [row] = await ports.readRecordsByIds(manager, "inventory.Asset", [asset.id]);
  expect(row?.values).toMatchObject({ tag: "LAP-7" });
});

type Ports = Awaited<ReturnType<typeof inventory>>["ports"];

/** The module fields the asset page shows for a record with these values, as the web decides. */
async function shownFields(
  ports: Ports,
  ctx: Parameters<Ports["listRecordTypes"]>[0],
  values: Record<string, unknown>,
): Promise<string[]> {
  const types = await ports.listRecordTypes(ctx);
  const asset = types.find(({ recordType }) => recordType === "inventory.Asset")!;
  return asset.fields
    .filter(
      ({ name, shownWhen }) =>
        name.startsWith("inventory.") && shownWhen && isFieldShown({ shownWhen }, values),
    )
    .map(({ name }) => name);
}
