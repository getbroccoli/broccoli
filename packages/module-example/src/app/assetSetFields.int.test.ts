import type { Orm } from "@getbroccoli/sdk/db";
import type { Grant, SecurityContext } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  assetCustomFields,
  expect,
  recordHistory,
  seedAsset,
  signedIn,
  test,
  testTransactor,
} from "#test/support";
import { assetRepository } from "../db";

test("an asset manager sets a Settings field, with a history line", async ({ orm }) => {
  const { customFields, manager } = await withWarrantyEnd(orm);
  const asset = await seedAsset(orm, { name: "Asset 1" });

  await setFields(orm, customFields, manager, asset, { "custom.warrantyEnd": "2027-03-01" });

  expect(await fieldsOf(orm, asset)).toEqual({ "custom.warrantyEnd": "2027-03-01" });
  const history = await recordHistory.read(orm, ASSET_TYPE, asset, {});
  expect(history.edges.map(({ node }) => node.changes)).toMatchObject([
    [{ field: "fields.custom.warrantyEnd", oldValue: null, newValue: "2027-03-01" }],
  ]);
});

test("stores the cause a caller gives on the history line", async ({ orm }) => {
  const { customFields, manager } = await withWarrantyEnd(orm);
  const asset = await seedAsset(orm, { name: "Asset 1" });
  const cause = {
    kind: "PROCESS_RUN_STEP",
    ref: "00000000-0000-4000-8000-000000000001/2",
  } as const;

  await testTransactor(orm)((tx) =>
    customFields.setFields(
      manager,
      tx,
      ASSET_TYPE,
      asset,
      { "custom.warrantyEnd": "2027-03-01" },
      cause,
    ),
  );

  const history = await recordHistory.read(orm, ASSET_TYPE, asset, {});
  expect(history.edges.map(({ node }) => node.cause)).toEqual([cause]);
});

test("refuses a value of the wrong type and stores nothing", async ({ orm }) => {
  const { customFields, manager } = await withWarrantyEnd(orm);
  const asset = await seedAsset(orm, { name: "Asset 1" });

  await expect(
    setFields(orm, customFields, manager, asset, { "custom.warrantyEnd": "soon" }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });

  expect(await fieldsOf(orm, asset)).toEqual({});
});

test("refuses a coordinator who reads assets but cannot update them", async ({ orm }) => {
  const { customFields, grantsOf } = await withWarrantyEnd(orm);
  const asset = await seedAsset(orm, { name: "Asset 1" });
  const ben = signedIn(orm, { employeeId: null, grants: grantsOf("acme.example.COORDINATOR") });

  await expect(
    setFields(orm, customFields, ben, asset, { "custom.warrantyEnd": "2027-03-01" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  expect(await fieldsOf(orm, asset)).toEqual({});
});

test("refuses an update grant listing only built-in fields", async ({ orm }) => {
  const { customFields } = await withWarrantyEnd(orm);
  const asset = await seedAsset(orm, { name: "Asset 1" });
  const renamer = signedIn(orm, {
    employeeId: null,
    grants: [{ ...updateAssets, fields: ["name"] }],
  });

  await expect(
    setFields(orm, customFields, renamer, asset, { "custom.warrantyEnd": "2027-03-01" }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    fieldErrors: [{ field: "custom.warrantyEnd", code: "not_allowed" }],
  });

  expect(await fieldsOf(orm, asset)).toEqual({});
});

test.for(["acme.example.purchasePrice", "custom.retired", "custom.nothing"])(
  "refuses setting %s as a field assets lack",
  async (id, { orm }) => {
    const { customFields, settings, manager } = await withWarrantyEnd(orm);
    await settings.createCustomField(ADMIN, {
      recordType: ASSET_TYPE,
      type: "text",
      label: "Retired",
    });
    await settings.updateCustomField(ADMIN, { id: "custom.retired", active: false });
    const asset = await seedAsset(orm, { name: "Asset 1" });

    await expect(setFields(orm, customFields, manager, asset, { [id]: 1 })).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: `fields.${id}`, code: "unknown" }],
    });

    expect(await fieldsOf(orm, asset)).toEqual({});
  },
);

test("refuses an unknown asset as not found", async ({ orm }) => {
  const { customFields, manager } = await withWarrantyEnd(orm);

  await expect(
    setFields(orm, customFields, manager, "01900000-0000-7000-8000-000000000000", {
      "custom.warrantyEnd": "2027-03-01",
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("refuses to delete a Settings field once an asset holds its value", async ({ orm }) => {
  const { customFields, settings, manager } = await withWarrantyEnd(orm);
  const asset = await seedAsset(orm, { name: "Asset 1" });
  await setFields(orm, customFields, manager, asset, { "custom.warrantyEnd": "2027-03-01" });

  await expect(
    settings.deleteCustomField(ADMIN, { id: "custom.warrantyEnd" }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Records or their history hold values of this field. Make it inactive instead.",
  });
});

test("refuses to make a Settings field inactive while a module process writes it", async ({
  orm,
}) => {
  const { settings } = await withWarrantyEnd(orm, [warrantyProcess]);

  await expect(
    settings.updateCustomField(ADMIN, { id: "custom.warrantyEnd", active: false }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "This field must stay active while process acme.example/warranty uses it.",
  });
});

test("refuses to delete a Settings field with no values while a module process writes it", async ({
  orm,
}) => {
  const { settings } = await withWarrantyEnd(orm, [warrantyProcess]);

  await expect(
    settings.deleteCustomField(ADMIN, { id: "custom.warrantyEnd" }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Records or their history hold values of this field. Make it inactive instead.",
  });
});

const ASSET_TYPE = "acme.example.Asset";

const warrantyProcess = {
  processKey: "acme.example/warranty",
  recordTypes: [ASSET_TYPE],
  dateFields: [],
  employeeFields: [],
  customFields: ["custom.warrantyEnd"],
};

const updateAssets: Grant = {
  key: "acme.example.asset.update.all",
  object: "acme.example.asset",
  actions: ["read", "update"],
  scope: "all",
};

/**
 * Assets with a Settings field "Warranty end" and a sensitive module field "Purchase price";
 * `moduleProcessUses` use their fields.
 */
async function withWarrantyEnd(
  orm: Orm,
  moduleProcessUses: Parameters<typeof assetCustomFields>[2] = [],
) {
  const assets = await assetCustomFields(
    orm,
    [
      {
        id: "acme.example.purchasePrice",
        on: ASSET_TYPE,
        type: "number",
        label: "Purchase price",
        position: 10,
        sensitive: true,
      },
    ],
    moduleProcessUses,
  );
  await assets.settings.createCustomField(ADMIN, {
    recordType: ASSET_TYPE,
    type: "date",
    label: "Warranty end",
  });
  const manager = signedIn(orm, {
    employeeId: null,
    grants: assets.grantsOf("acme.example.ASSET_MANAGER"),
  });
  return { ...assets, manager };
}

function setFields(
  orm: Orm,
  customFields: Awaited<ReturnType<typeof assetCustomFields>>["customFields"],
  ctx: SecurityContext,
  assetId: string,
  values: Record<string, unknown>,
) {
  return testTransactor(orm)((tx) => customFields.setFields(ctx, tx, ASSET_TYPE, assetId, values));
}

async function fieldsOf(orm: Orm, id: string) {
  const [asset] = await assetRepository(orm).findByIds([id]);
  return asset!.fields;
}
