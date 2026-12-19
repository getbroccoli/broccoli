import { defineModule, type ModuleDependencies } from "@getbroccoli/sdk/module";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { Notifications } from "@getbroccoli/sdk/notifications";
import type { Records } from "@getbroccoli/sdk/records";

// eslint-disable-next-line broccoliImports/import-rules -- the package's own metadata, outside its source folders.
import packageJson from "../package.json" with { type: "json" };

import { inventoryAgentTools } from "./agent";
import {
  ASSET_CUSTOM_FIELDS,
  ASSET_RECORD_TYPE,
  assetActions,
  createAssets,
  assetHandedOutEmail,
  assetPage,
  assetRecordType,
  assetTakenBackEmail,
  CATEGORY_RECORD_TYPE,
  categoryActions,
  categoryRecordType,
  HANDED_OUT_EMAIL,
  HOLDING_HISTORY_CAUSES,
  HOLDING_RECORD_TYPE,
  holdingActions,
  holdingRecordType,
  inventoryDemo,
  inventoryPage,
  inventoryPermissions,
  inventoryReset,
  labelsPage,
  MODEL_RECORD_TYPE,
  createModels,
  modelActions,
  modelPage,
  myAssetPage,
  myInventoryPage,
  modelRecordType,
  TAKEN_BACK_EMAIL,
} from "./app";
import { inventoryMigrations } from "./migrations";

// Public values.
export { inventoryMigrations } from "./migrations";
export { MANAGER_PROFILE_KEY } from "./app";
export { CATEGORY } from "./domain";

/** What inventory takes from Broccoli. */
type InventoryModuleDependencies = Pick<ModuleDependencies, "orm" | "logger"> & {
  records: Records;
  employees: Employees;
  notifications?: Notifications;
};

/** Inventory: the company's assets and their models, who holds each and where it is. */
export const inventoryModule = defineModule({
  id: "inventory",
  version: "0.1.0",
  sdkRange: packageJson.peerDependencies["@getbroccoli/sdk"],
  dependsOn: ["employees", "records"],
  create: ({ orm, logger, records, employees, notifications }: InventoryModuleDependencies) => {
    const assets = assetRecordType(orm, employees);
    if (!assets.port) throw new Error("The asset record type has no port.");
    return {
      name: "inventory",
      recordTypes: {
        [ASSET_RECORD_TYPE]: {
          ...assets,
          create: createAssets({ records, employees, logger }),
        },
        [MODEL_RECORD_TYPE]: { ...modelRecordType(orm), create: createModels(records, logger) },
        [CATEGORY_RECORD_TYPE]: categoryRecordType(orm),
        [HOLDING_RECORD_TYPE]: holdingRecordType(orm),
      },
      fields: ASSET_CUSTOM_FIELDS,
      permissions: inventoryPermissions,
      appPages: [inventoryPage, assetPage, modelPage, myInventoryPage, myAssetPage, labelsPage],
      pageActions: {
        ...assetActions(records, logger),
        ...modelActions(records, logger),
        ...holdingActions({ records, employees, notifications, logger }),
        ...categoryActions(logger),
      },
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

export default { definition: inventoryModule, migrations: inventoryMigrations };
