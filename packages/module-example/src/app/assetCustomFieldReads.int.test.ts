import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Grant } from "@getbroccoli/sdk/security";

import { ADMIN, assetCustomFields, expect, seedAsset, signedIn, test } from "#test/support";

test("describes a Settings field added after the start among the asset fields", async ({ orm }) => {
  const { settings, ports } = await assetCustomFields(orm);

  await settings.createCustomField(ADMIN, warrantyEnd);

  const types = await ports.listRecordTypes(assetReader(orm));
  const assets = types.find(({ recordType }) => recordType === ASSET_TYPE)!;
  expect(assets.fields.map(({ name }) => name)).toEqual([
    "name",
    "pointsDone",
    "pointsTotal",
    "custom.warrantyEnd",
  ]);
  expect(assets.fields[3]).toEqual({
    name: "custom.warrantyEnd",
    label: "Warranty end",
    kind: "date",
    filterable: true,
    sortable: true,
  });
});

test("reads an asset's Settings field value, null when it has none", async ({ orm }) => {
  const { settings, ports } = await assetCustomFields(orm);
  await settings.createCustomField(ADMIN, warrantyEnd);
  const dated = await seedAsset(orm, {
    name: "Asset 1",
    fields: { "custom.warrantyEnd": "2027-03-01" },
  });
  const empty = await seedAsset(orm, { name: "Asset 2" });

  const rows = await ports.readRecordsByIds(assetReader(orm), ASSET_TYPE, [dated, empty], FIELDS);

  expect(rows.map(({ values }) => values)).toEqual([
    { name: "Asset 1", "custom.warrantyEnd": "2027-03-01" },
    { name: "Asset 2", "custom.warrantyEnd": null },
  ]);
});

test("lists assets sorted by a Settings field, with their values", async ({ orm }) => {
  const { settings, ports } = await assetCustomFields(orm);
  await settings.createCustomField(ADMIN, warrantyEnd);
  await seedAsset(orm, { name: "Asset 1", fields: { "custom.warrantyEnd": "2027-03-01" } });
  await seedAsset(orm, { name: "Asset 2", fields: { "custom.warrantyEnd": "2026-06-30" } });
  await seedAsset(orm, { name: "Asset 3" });

  const page = await ports.listRecords(assetReader(orm), ASSET_TYPE, {
    order: { field: "custom.warrantyEnd", direction: "ASC" },
    fields: FIELDS,
  });

  expect(page.edges.map(({ node }) => node.values)).toEqual([
    { name: "Asset 2", "custom.warrantyEnd": "2026-06-30" },
    { name: "Asset 1", "custom.warrantyEnd": "2027-03-01" },
    { name: "Asset 3", "custom.warrantyEnd": null },
  ]);
});

test("leaves an inactive Settings field out of the asset fields and values", async ({ orm }) => {
  const { settings, ports } = await assetCustomFields(orm);
  await settings.createCustomField(ADMIN, warrantyEnd);
  const asset = await seedAsset(orm, {
    name: "Asset 1",
    fields: { "custom.warrantyEnd": "2027-03-01" },
  });

  await settings.updateCustomField(ADMIN, { id: "custom.warrantyEnd", active: false });

  const reader = assetReader(orm);
  const types = await ports.listRecordTypes(reader);
  const [row] = await ports.readRecordsByIds(reader, ASSET_TYPE, [asset]);
  expect(types.find(({ recordType }) => recordType === ASSET_TYPE)!.fields).not.toContainEqual(
    expect.objectContaining({ name: "custom.warrantyEnd" }),
  );
  expect(row!.values).not.toHaveProperty(["custom.warrantyEnd"]);
});

test("refuses sorting assets by an inactive Settings field", async ({ orm }) => {
  const { settings, ports } = await assetCustomFields(orm);
  await settings.createCustomField(ADMIN, warrantyEnd);
  await settings.updateCustomField(ADMIN, { id: "custom.warrantyEnd", active: false });

  await expect(
    ports.listRecords(assetReader(orm), ASSET_TYPE, {
      order: { field: "custom.warrantyEnd", direction: "ASC" },
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "order.custom.warrantyEnd", code: "not_sortable" }],
  });
});

test("never shows a sensitive module field on assets, even to a reader whose grant names it", async ({
  orm,
}) => {
  const { ports } = await assetCustomFields(orm, [PURCHASE_PRICE]);
  const asset = await seedAsset(orm, {
    name: "Asset 1",
    fields: { [PURCHASE_PRICE.id]: 1200 },
  });
  const reader = priceReader(orm);

  const types = await ports.listRecordTypes(reader);
  const [read] = await ports.readRecordsByIds(reader, ASSET_TYPE, [asset]);
  const page = await ports.listRecords(reader, ASSET_TYPE, {});

  expect(types.find(({ recordType }) => recordType === ASSET_TYPE)!.fields).not.toContainEqual(
    expect.objectContaining({ name: PURCHASE_PRICE.id }),
  );
  expect(read!.values).not.toHaveProperty([PURCHASE_PRICE.id]);
  expect(page.edges[0]!.node.values).not.toHaveProperty([PURCHASE_PRICE.id]);
});

const FIELDS_INVALID = { field: "fields", code: "invalid" };

test.for(
  ["acme.example.purchasePrice", "custom.warrantyEnd", "custom.unknown"].flatMap((name) => [
    {
      name,
      operation: "filter",
      args: { filter: [{ field: name, isEmpty: true }] },
      refused: { field: `filter.${name}`, code: "not_filterable" },
    },
    {
      name,
      operation: "order",
      args: { order: { field: name, direction: "ASC" } as const },
      refused: { field: `order.${name}`, code: "not_sortable" },
    },
    { name, operation: "fields", args: { fields: [name] }, refused: FIELDS_INVALID },
  ]),
)("refuses $operation on $name as on a field assets lack", async ({ args, refused }, { orm }) => {
  const { settings, ports } = await assetCustomFields(orm, [PURCHASE_PRICE]);
  await settings.createCustomField(ADMIN, warrantyEnd);
  await settings.updateCustomField(ADMIN, { id: "custom.warrantyEnd", active: false });

  await expect(ports.listRecords(priceReader(orm), ASSET_TYPE, args)).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [refused],
  });
});

const ASSET_TYPE = "acme.example.Asset";

const FIELDS = ["name", "custom.warrantyEnd"];

const warrantyEnd = { recordType: ASSET_TYPE, type: "date", label: "Warranty end" } as const;

const PURCHASE_PRICE: CustomFieldDeclaration = {
  id: "acme.example.purchasePrice",
  on: ASSET_TYPE,
  type: "number",
  label: "Purchase price",
  position: 10,
  sensitive: true,
};

const readAssets: Grant = {
  key: "acme.example.asset.read.all",
  object: "acme.example.asset",
  actions: ["read"],
  scope: "all",
};

function assetReader(orm: Orm) {
  return signedIn(orm, { employeeId: null, grants: [readAssets] });
}

/** Reads every asset, through a grant naming the sensitive purchase price. */
function priceReader(orm: Orm) {
  return signedIn(orm, {
    employeeId: null,
    grants: [{ ...readAssets, sensitiveFields: [PURCHASE_PRICE.id] }],
  });
}
