import { createRecordHistoryReaderService, expect, inventory, test } from "#test/support";
import { inventoryAssets, inventoryHoldings, inventoryModels } from "../db";
import { CATEGORY } from "../domain";

const ASSET_TYPE = "inventory.Asset";
const SINCE = "2026-03-01";

test("imports 40 assets, 6 models and 12 holders in one go, and emails nobody", async ({
  orm,
  seed,
}) => {
  const { create, imports, as, flow, registry } = await inventory(orm, seed);
  const manager = await as("inventory.MANAGER");
  const holders = await Promise.all(
    Array.from({ length: 12 }, (_, index) =>
      seed.employee({
        firstName: "Holder",
        lastName: String(index + 1),
        email: `holder${index + 1}@example.com`,
      }),
    ),
  );
  const london = await seed.location("London office");
  for (const name of ["MacBook Pro 14", "iPhone 16", "Dell UltraSharp", "Office chair"]) {
    await create(manager, "inventory.Model", { name, category: CATEGORY.OTHER });
  }
  const sheet = catalogueSheet(holders.map(({ email }) => email!));

  const file = await imports.readFile(manager, ASSET_TYPE, bytes(sheet));
  const reviewed = await imports.review(manager, ASSET_TYPE, file);
  const result = await imports.create(manager, ASSET_TYPE, file);

  expect(reviewed.newRecords).toEqual([
    {
      field: "model",
      title: "ThinkPad X1",
      values: { manufacturer: "Lenovo", category: CATEGORY.ELECTRONIC_DEVICE },
    },
    {
      field: "model",
      title: "Standing desk",
      values: { manufacturer: "IKEA", category: CATEGORY.FURNITURE },
    },
  ]);
  expect(reviewed.rows.flatMap(({ problems }) => problems)).toEqual([]);
  expect(result).toEqual({ created: 40, problems: [] });
  const assets = await orm.select().from(inventoryAssets);
  const models = await orm.select().from(inventoryModels);
  expect(models).toHaveLength(6);
  expect(models.find(({ name }) => name === "ThinkPad X1")).toMatchObject({
    manufacturer: "Lenovo",
    categoryId: CATEGORY.ELECTRONIC_DEVICE,
  });
  expect(models.find(({ name }) => name === "Standing desk")).toMatchObject({
    manufacturer: "IKEA",
    categoryId: CATEGORY.FURNITURE,
  });
  expect(assets.map(({ tag }) => tag).sort()).toEqual(
    [
      "00042",
      "LAP-7",
      "00007",
      "A-1",
      "A-2",
      "A-3",
      "A-4",
      "A-5",
      "A-6",
      "A-7",
      ...blankTags(),
    ].sort(),
  );
  const assigned = assets.filter(({ status }) => status === "ASSIGNED");
  const stock = assets.filter(({ status }) => status === "IN_STOCK");
  expect(assigned).toHaveLength(16);
  expect(stock).toHaveLength(24);
  expect(assigned.every(({ locationId }) => locationId === null)).toBe(true);
  expect(stock.every(({ locationId }) => locationId === london.id)).toBe(true);
  const holdings = await orm.select().from(inventoryHoldings);
  expect(holdings).toHaveLength(16);
  expect(holdings.every(({ until }) => until === null)).toBe(true);
  const holderId = new Map(holders.map(({ id, email }) => [email, id]));
  for (const [index, asset] of assets.sort(bySerial).entries()) {
    const email = holderEmail(index);
    expect(asset).toMatchObject({
      serialNumber: `SN-${index}`,
      purchaseDate: "2026-01-15",
      purchasePriceMinor: 10000n,
      purchasePriceCurrency: "GBP",
      status: email ? "ASSIGNED" : "IN_STOCK",
      holderId: email ? holderId.get(email) : null,
      holderSince: email ? SINCE : null,
      returnBy: null,
    });
    if (!email) continue;
    expect(holdings.filter(({ assetId }) => assetId === asset.id)).toEqual([
      expect.objectContaining({
        employeeId: holderId.get(email),
        from: SINCE,
        returnBy: null,
        until: null,
      }),
    ]);
  }
  const histories = await createRecordHistoryReaderService(orm, registry).readHistories(
    manager,
    ASSET_TYPE,
    assigned.map(({ id }) => id),
    {},
  );
  for (const asset of assigned) {
    const holder = holders.find(({ id }) => id === asset.holderId);
    const lines = histories
      .get(asset.id)!
      .edges.map(({ node }) => ({ kind: node.cause.kind, reason: node.reason }));
    expect(lines).toEqual(
      expect.arrayContaining([
        {
          kind: "inventory.handed_out",
          reason: `Handed out to ${holder!.firstName} ${holder!.lastName}`,
        },
      ]),
    );
  }
  expect(flow.queuedJobs).toEqual([]);
});

/** 30 numbered tags, skipping the ones the typed tags in the catalogue sheet take. */
function blankTags(): string[] {
  const taken = new Set(["00007", "00042"]);
  const tags: string[] = [];
  for (let number = 1; tags.length < 30; number += 1) {
    const tag = String(number).padStart(5, "0");
    if (!taken.has(tag)) tags.push(tag);
  }
  return tags;
}

const EXISTING = ["MacBook Pro 14", "iPhone 16", "Dell UltraSharp", "Office chair"];
const ADDED = [
  { name: "ThinkPad X1", manufacturer: "Lenovo", category: "Electronic device" },
  { name: "Standing desk", manufacturer: "IKEA", category: "Furniture" },
];
const MODELS = [
  ...EXISTING.map((name) => ({ name, manufacturer: "Acme", category: "Other" })),
  ...ADDED,
];
const TYPED = ["42", "LAP-7", "7", "A-1", "A-2", "A-3", "A-4", "A-5", "A-6", "A-7"];

/** Holders 1–4 each take two assets; holders 5–12 take one. Rows 17–40 stay in stock. */
function holderEmail(index: number): string | null {
  if (index >= 16) return null;
  const holder = index < 8 ? Math.floor(index / 2) : index - 4;
  return `holder${holder + 1}@example.com`;
}

function catalogueSheet(emails: string[]): string {
  expect(emails).toHaveLength(12);
  const header = [
    "Model",
    "Tag",
    "Serial number",
    "Holder",
    "Since",
    "Location",
    "Purchase date",
    "Purchase price",
    "Model manufacturer",
    "Model category",
  ].join(",");
  const rows = Array.from({ length: 40 }, (_, index) => {
    const model = MODELS[index % MODELS.length]!;
    const email = holderEmail(index);
    return [
      model.name,
      TYPED[index] ?? "",
      `SN-${index}`,
      email ?? "",
      email ? SINCE : "",
      email ? "" : "London office",
      "2026-01-15",
      "100.00",
      model.manufacturer,
      model.category,
    ].join(",");
  });
  return [header, ...rows].join("\n");
}

function bySerial(left: { serialNumber: string | null }, right: { serialNumber: string | null }) {
  return Number(left.serialNumber?.slice(3)) - Number(right.serialNumber?.slice(3));
}

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
