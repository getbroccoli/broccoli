import { defineModule, type ModuleDependencies } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";

// eslint-disable-next-line broccoliImports/import-rules -- the package's own metadata, outside its source folders.
import packageJson from "../package.json" with { type: "json" };

import {
  ASSET_CUSTOM_FIELDS,
  ASSET_RECORD_TYPE,
  assetActions,
  assetPage,
  assetRecordType,
  CATEGORY_RECORD_TYPE,
  categoryRecordType,
  HOLDING_RECORD_TYPE,
  holdingRecordType,
  inventoryPage,
  inventoryPermissions,
  MODEL_RECORD_TYPE,
  modelActions,
  modelPage,
  modelRecordType,
} from "./app";
import { inventoryMigrations } from "./migrations";

// Public values.
export { inventoryMigrations } from "./migrations";
export { MANAGER_PROFILE_KEY } from "./app";
export { CATEGORY } from "./domain";

/** What inventory takes from Broccoli. */
type InventoryModuleDependencies = Pick<ModuleDependencies, "orm" | "logger"> & {
  records: Records;
};

/** Inventory: the company's assets and their models, who holds each and where it is. */
export const inventoryModule = defineModule({
  id: "inventory",
  version: "0.1.0",
  sdkRange: packageJson.peerDependencies["@getbroccoli/sdk"],
  dependsOn: ["employees", "records"],
  create: ({ orm, logger, records }: InventoryModuleDependencies) => ({
    name: "inventory",
    recordTypes: {
      [ASSET_RECORD_TYPE]: assetRecordType(orm),
      [MODEL_RECORD_TYPE]: modelRecordType(orm),
      [CATEGORY_RECORD_TYPE]: categoryRecordType(orm),
      [HOLDING_RECORD_TYPE]: holdingRecordType(orm),
    },
    fields: ASSET_CUSTOM_FIELDS,
    permissions: inventoryPermissions,
    appPages: [inventoryPage, assetPage, modelPage],
    pageActions: { ...assetActions(records, logger), ...modelActions(records, logger) },
  }),
});

export default { definition: inventoryModule, migrations: inventoryMigrations };
