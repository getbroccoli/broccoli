import type { Orm } from "@getbroccoli/sdk/db";
import {
  type AppPageDeclaration,
  defineModule,
  type ModuleCreateDependencies,
} from "@getbroccoli/sdk/module";

import packageJson from "../package.json" with { type: "json" };

import { inventoryAgentTools } from "./agent";
import {
  ASSET_CUSTOM_FIELDS,
  ASSET_RECORD_TYPE,
  assetActions,
  assetCreate,
  assetHandedOutEmail,
  assetPage,
  assetRecordType,
  assetTakenBackEmail,
  bulkAssetActions,
  CATEGORY_RECORD_TYPE,
  categoryActions,
  categoryRecordType,
  HANDED_OUT_EMAIL,
  handOutReservedJob,
  HOLDING_HISTORY_CAUSES,
  HOLDING_RECORD_TYPE,
  holdingActions,
  holdingRecordType,
  inventoryDemo,
  inventoryPage,
  inventoryPermissions,
  inventoryReset,
  labelsPage,
  bulkPages,
  MODEL_RECORD_TYPE,
  modelActions,
  modelCreate,
  modelPage,
  myAssetPage,
  myInventoryPage,
  modelRecordType,
  newAssetPage,
  setupActions,
  setupFirst,
  setupPage,
  TAKEN_BACK_EMAIL,
} from "./app";
import { inventoryMigrations } from "./migrations";

// Public values.
export { inventoryMigrations } from "./migrations";
export { MANAGER_PROFILE_KEY } from "./app";
export { CATEGORY } from "./domain";

/** Inventory: the company's assets and their models, who holds each and where it is. */
export const inventoryModule = defineModule({
  id: "inventory",
  version: "0.1.0",
  sdkRange: packageJson.peerDependencies["@getbroccoli/sdk"],
  dependsOn: ["employees", "records"],
  create: ({
    orm,
    transact,
    logger,
    records,
    employees,
    notifications,
  }: Pick<ModuleCreateDependencies, "orm" | "transact" | "logger" | "employees" | "records"> &
    Partial<Pick<ModuleCreateDependencies, "notifications">>) => {
    const assets = assetRecordType(orm, employees);
    if (!assets.port) throw new Error("The asset record type has no port.");
    return {
      name: "inventory",
      recordTypes: {
        [ASSET_RECORD_TYPE]: {
          ...assets,
          create: assetCreate(orm, { records, employees, logger }),
        },
        [MODEL_RECORD_TYPE]: {
          ...modelRecordType(orm),
          create: modelCreate(orm),
        },
        [CATEGORY_RECORD_TYPE]: categoryRecordType(orm),
        [HOLDING_RECORD_TYPE]: holdingRecordType(orm),
      },
      fields: ASSET_CUSTOM_FIELDS,
      permissions: inventoryPermissions,
      appPages: inventoryPages(orm),
      pageActions: {
        ...assetActions(records, logger),
        ...modelActions(records, logger),
        ...holdingActions({ records, employees, notifications, logger }),
        ...bulkAssetActions({ records, employees, notifications, logger }),
        ...categoryActions(logger),
        ...setupActions(records, logger),
      },
      jobs: handOutReservedJob({ orm, transact, records, employees, notifications, logger }),
      historyCauses: HOLDING_HISTORY_CAUSES,
      emailTemplates: {
        [HANDED_OUT_EMAIL]: assetHandedOutEmail(orm),
        [TAKEN_BACK_EMAIL]: assetTakenBackEmail(orm),
      },
      parts: {
        demo: inventoryDemo({ records, employees, logger }),
        reset: inventoryReset(records),
        agentTools: inventoryAgentTools({ records, employees, assets: assets.port }),
      },
    };
  },
});

/** Inventory's pages; setup opens in place of the two in the menu until it is finished. */
function inventoryPages(orm: Orm): AppPageDeclaration[] {
  const opensFirst = setupFirst(orm);
  return [
    { ...inventoryPage, opensFirst },
    { ...myInventoryPage, opensFirst },
    assetPage,
    newAssetPage,
    modelPage,
    myAssetPage,
    labelsPage,
    setupPage,
    ...bulkPages,
  ];
}

export default { definition: inventoryModule, migrations: inventoryMigrations };
