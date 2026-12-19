import { expect, handOut, inventory, test } from "#test/support";
import { CATEGORY } from "../domain";
import { OVERDUE } from "./inventoryPage";

const TODAY = "2026-12-19";

interface PageCondition {
  field: string;
  in?: string[];
  notIn?: string[];
  from?: string | null;
  to?: string | null;
}

/** The view's conditions as the web sends them to the list, with `$today` as `TODAY`. */
function listFilter(conditions: readonly PageCondition[]) {
  const today = (value: string | null | undefined) => (value === "$today" ? TODAY : value);
  return conditions.map(({ field, in: inValues, notIn, from, to }) => ({
    field,
    ...(inValues && { inJson: inValues.map(today) }),
    ...(notIn && { notInJson: notIn.map(today) }),
    ...(from !== undefined && { fromJson: today(from), toJson: today(to) }),
  }));
}

test("Overdue lists assigned assets due before today, not those due today", async ({
  orm,
  seed,
}) => {
  const { as, addAsset, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const holder = (await seed.employee()).id;
  const yesterday = await addAsset(manager, { name: "Due yesterday" });
  const today = await addAsset(manager, { name: "Due today" });
  await addAsset(manager, { name: "In stock" });
  await handOut(orm, yesterday.id, holder, { returnBy: "2026-12-18" });
  await handOut(orm, today.id, holder, { returnBy: TODAY });

  const page = await ports.listRecords(manager, "inventory.Asset", { filter: listFilter(OVERDUE) });

  expect(page.edges.map(({ node }) => node.id)).toEqual([yesterday.id]);
});

test("finds an asset by its tag, its serial number or its model's name", async ({ orm, seed }) => {
  const { as, addAsset, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const asset = await addAsset(manager, {
    name: "Dell Latitude",
    tag: "LAP-77",
    serialNumber: "SN-9Q4",
  });
  await addAsset(manager, { name: "Desk" });

  for (const search of ["LAP-77", "SN-9Q4", "Latitude"]) {
    const page = await ports.listRecords(manager, "inventory.Asset", { search });
    expect(page.edges.map(({ node }) => node.id)).toEqual([asset.id]);
  }
});

test("filters assets by their model's category", async ({ orm, seed }) => {
  const { as, addAsset, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const van = await addAsset(manager, { name: "Ford Transit Custom", category: CATEGORY.VEHICLE });
  await addAsset(manager, { name: "MacBook Pro", category: CATEGORY.ELECTRONIC_DEVICE });

  const page = await ports.listRecords(manager, "inventory.Asset", {
    filter: [{ field: "category", inJson: [CATEGORY.VEHICLE] }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([van.id]);
});

test("exports the asset list as CSV", async ({ orm, seed }) => {
  const { as, addAsset, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  await addAsset(manager, {
    name: "MacBook Pro",
    category: CATEGORY.ELECTRONIC_DEVICE,
    tag: "00042",
    serialNumber: "C02XG",
    purchasePrice: { minor: "189900", currency: "GBP" },
  });

  const csv = await ports.exportRecords(manager, "inventory.Asset", {
    fields: ["title", "category", "status", "serialNumber", "purchasePrice"],
  });

  expect(
    csv.text
      .trim()
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/),
  ).toEqual([
    "Asset,Category,Status,Serial number,Purchase price,Purchase price currency",
    "MacBook Pro · 00042,Electronic device,In stock,C02XG,1899.00,GBP",
  ]);
});

test("counts a model's assets and lists categories in their order", async ({ orm, seed }) => {
  const { as, addAsset, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  await addAsset(manager, { name: "Chair" });

  const models = await ports.listRecords(manager, "inventory.Model", {});
  const categories = await ports.listRecords(manager, "inventory.Category", {});

  expect(models.edges.map(({ node }) => node.values)).toMatchObject([{ name: "Chair", assets: 1 }]);
  expect(categories.edges.map(({ node }) => node.title)).toEqual([
    "Electronic device",
    "Office equipment",
    "Furniture",
    "Uniform and workwear",
    "Vehicle",
    "Software licence",
    "Keys and access cards",
    "Other",
  ]);
});
