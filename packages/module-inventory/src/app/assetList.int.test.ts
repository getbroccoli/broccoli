import { queryCounter } from "@getbroccoli/sdk/testing";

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

test("lists the same models to a manager and an employee with asset counts only for the manager", async ({
  orm,
  seed,
}) => {
  const { as, addAsset, ports } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const employee = await as("EMPLOYEE");
  await addAsset(manager, { name: "Chair" });
  await addAsset(manager, { name: "Desk" });

  const managerPage = await ports.listRecords(manager, "inventory.Model", {});
  const employeePage = await ports.listRecords(employee, "inventory.Model", {});
  const managerIds = managerPage.edges.map(({ node }) => node.id);
  const employeeIds = employeePage.edges.map(({ node }) => node.id);

  expect(managerIds).toEqual(employeeIds);
  expect(await managerPage.totalCount()).toBe(managerPage.edges.length);
  expect(await employeePage.totalCount()).toBe(employeePage.edges.length);
  expect(managerPage.edges.map(({ node }) => node.values.assets)).toEqual([1, 1]);
  expect(employeePage.edges.map(({ node }) => node.values.assets)).toEqual([null, null]);
});

test("reads models by id, including an uppercase uuid, and omits malformed and missing ids", async ({
  orm,
  seed,
}) => {
  const { as, addAsset, ports, records } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  await addAsset(manager, { name: "Chair" });
  await addAsset(manager, { name: "Desk" });
  const [chair, desk] = (await ports.listRecords(manager, "inventory.Model", {})).edges.map(
    ({ node }) => node,
  );
  const missing = "00000000-0000-4000-8000-000000000001";

  const found = await records.read(manager, "inventory.Model", [
    chair!.id.toUpperCase(),
    "not-a-uuid",
    missing,
    desk!.id,
  ]);

  expect(found.get(chair!.id.toUpperCase())).toMatchObject({ id: chair!.id, title: "Chair" });
  expect(found.get(desk!.id)).toMatchObject({ id: desk!.id, title: "Desk" });
  expect(found.has("not-a-uuid")).toBe(false);
  expect(found.has(missing)).toBe(false);
  expect(found.size).toBe(2);
});

test("reads no model rows for empty and malformed ids without querying", async ({ orm, seed }) => {
  const counter = queryCounter(orm);
  const { as, registry } = await inventory(counter.orm, seed);
  const manager = await as("inventory.MANAGER");
  const port = registry["inventory.Model"]?.port;
  if (!port) throw new Error("The model record type has no port.");

  const { result, queries } = await counter.count(() => port.read(manager, ["", "not-a-uuid"]));

  expect(result.size).toBe(0);
  expect(queries).toBe(0);
});

test("reads several models with the same query count as one", async ({ orm, seed }) => {
  const counter = queryCounter(orm);
  const { as, addAsset, ports, records } = await inventory(counter.orm, seed);
  const manager = await as("inventory.MANAGER");
  await addAsset(manager, { name: "Chair" });
  await addAsset(manager, { name: "Desk" });
  await addAsset(manager, { name: "Lamp" });
  const ids = (await ports.listRecords(manager, "inventory.Model", {})).edges.map(
    ({ node }) => node.id,
  );

  const one = await counter.count(() => records.read(manager, "inventory.Model", ids.slice(0, 1)));
  const three = await counter.count(() =>
    records.read(manager, "inventory.Model", ids.slice(0, 3)),
  );

  expect(one.result.size).toBe(1);
  expect(three.result.size).toBe(3);
  expect(one.queries).toBeGreaterThan(0);
  expect(three.queries).toBe(one.queries);
});
