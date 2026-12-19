import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { ADMIN, expect, inventory, test, testTransactor } from "#test/support";
import { ASSET_RECORD_TYPE } from "../app";
import { CATEGORY } from "../domain";
import { createAssetAgentToolService } from "./assetToolService";

type Kit = Awaited<ReturnType<typeof inventory>>;

test("shows a category's fields and keeps a choice's stored id", async ({ orm, seed }) => {
  const kit = await inventory(orm, seed);
  const keeper = await seed.employee();
  const manager = await kit.as("inventory.MANAGER", keeper.id);
  const laptop = await kit.addAsset(manager, {
    name: "MacBook Pro 14",
    category: CATEGORY.ELECTRONIC_DEVICE,
    tag: "00011",
  });
  const van = await kit.addAsset(manager, {
    name: "Ford Transit Custom",
    category: CATEGORY.VEHICLE,
    tag: "00012",
  });
  await saveCategoryFields(orm, kit, manager, laptop.id, van.id);

  const agent = await kit.agent("inventory.MANAGER", keeper.id);
  const tools = assetTools(kit);
  const laptopFields = (await tools.findAssets(agent, { query: "00011" })).assets[0]!.fields;
  const vanFields = (await tools.findAssets(agent, { query: "00012" })).assets[0]!.fields;

  expect(laptopFields["Operating system"]).toBe("macos");
  expect(laptopFields).not.toHaveProperty("VIN");
  expect(laptopFields).not.toHaveProperty("Cost centre");
  expect(vanFields.VIN).toBe("DEMO-VIN");
  expect(vanFields.Registration).toBeNull();
  expect(vanFields).not.toHaveProperty("Operating system");
});

function assetTools(kit: Kit) {
  const port = kit.module.recordTypes[ASSET_RECORD_TYPE].port;
  if (!port) throw new Error("The asset record type has no port.");
  return createAssetAgentToolService({
    records: kit.records,
    employees: kit.employees,
    assets: port,
  });
}

/** A laptop's operating system, a van's VIN, and a Settings field the agent must leave out. */
async function saveCategoryFields(
  orm: Orm,
  kit: Kit,
  manager: SecurityContext,
  laptopId: string,
  vanId: string,
) {
  const costCentre = await kit.customFields.settings.createCustomField(ADMIN, {
    recordType: "inventory.Asset",
    type: "text",
    label: "Cost centre",
  });
  await testTransactor(orm)(async (tx) => {
    await kit.records.saveField(manager, tx, {
      recordType: "inventory.Asset",
      recordId: laptopId,
      field: "inventory.operatingSystem",
      value: "macos",
    });
    await kit.records.saveField(manager, tx, {
      recordType: "inventory.Asset",
      recordId: vanId,
      field: "inventory.vin",
      value: "DEMO-VIN",
    });
    await kit.records.saveField(manager, tx, {
      recordType: "inventory.Asset",
      recordId: laptopId,
      field: costCentre.id,
      value: "Fleet",
    });
  });
}
