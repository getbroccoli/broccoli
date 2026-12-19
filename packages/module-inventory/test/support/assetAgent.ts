import { ADMIN, testTransactor } from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createAssetAgentToolService, type AssetAgentToolService } from "../../src/agent";
import { ASSET_RECORD_TYPE } from "../../src/app";
import type { inventory } from "./inventory";

type Kit = Awaited<ReturnType<typeof inventory>>;

/** The asset tools, listed through the module's own port and read through its records handle. */
export function assetAgentTools(kit: {
  module: Kit["module"];
  records: Kit["records"];
  employees: Kit["employees"];
}): AssetAgentToolService {
  const port = kit.module.recordTypes[ASSET_RECORD_TYPE].port;
  if (!port) throw new Error("The asset record type has no port.");
  return createAssetAgentToolService({
    records: kit.records,
    employees: kit.employees,
    assets: port,
  });
}

/** Hands `assetId` to `holder` as `manager`. `from` defaults to today. */
export function handTo(
  kit: { call: Kit["call"] },
  manager: SecurityContext,
  assetId: string,
  holder: string,
  from?: string,
) {
  return kit.call(manager, "inventory.handOut", {
    assetId,
    holder,
    conditionOut: "GOOD",
    ...(from && { from }),
  });
}

export function holderName(person: { id: string; firstName: string; lastName: string }) {
  return { id: person.id, name: `${person.firstName} ${person.lastName}` };
}

export function noMatch(query: string): string {
  return `No asset you can see matches "${query}".`;
}

/** A laptop's operating system, a van's VIN, and a Settings field the agent must leave out. */
export async function saveCategoryFields(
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
