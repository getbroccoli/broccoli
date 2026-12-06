import type { Employees } from "@broccoli/sdk/employees";
import { defineModule, type ModuleDependencies } from "@broccoli/sdk/module";
import type { Records } from "@broccoli/sdk/records";
import type { ModulePermissions } from "@broccoli/sdk/security";

import {
  boardPage,
  itemsProcess,
  exampleReset,
  itemActions,
  itemPage,
  itemUpdated,
  reviewPage,
  reviewProcess,
  itemRecordType,
  reassignPage,
  requestActions,
  requestPage,
  requestProcess,
  setItemStatus,
  assetRecordType,
} from "./app";
// eslint-disable-next-line boundaries/no-unknown-dependencies -- the package's own manifest, outside its source folders.
import manifest from "../broccoli-module.json" with { type: "json" };
import { exampleMigrations } from "./migrations";

// Public values.
export { itemRecordType, assetRecordType } from "./app";
export { exampleMigrations } from "./migrations";

export const exampleModule = defineModule({
  id: manifest.id,
  version: manifest.version,
  sdkRange: manifest.sdk,
  dependsOn: manifest.dependsOn,
  create: ({
    orm,
    employees,
    records,
  }: Pick<ModuleDependencies, "orm"> & { employees: Employees; records: Records }) => ({
    name: manifest.id,
    recordTypes: {
      "acme.example.Asset": assetRecordType(orm),
      "acme.example.Item": itemRecordType(orm),
    },
    permissions: EXAMPLE_PERMISSIONS,
    parts: { reset: exampleReset(records) },
    processes: [itemsProcess, reviewProcess, requestProcess],
    processActions: {
      ...itemActions(employees, records),
      "acme.example.setItemStatus": setItemStatus(records),
      ...requestActions(records),
    },
    triggeringEvents: { "acme.example.item_updated": itemUpdated },
    pages: [boardPage, itemPage, reassignPage, reviewPage, requestPage],
  }),
});

/** The package's server entry: the module and its migrations, as a server composes them. */
export default { definition: exampleModule, migrations: exampleMigrations };

const EXAMPLE_PERMISSIONS: ModulePermissions = {
  grants: {
    EMPLOYEE: [
      {
        key: "acme.example.item.read.self",
        object: "acme.example.item",
        actions: ["read"],
        scope: "self",
      },
    ],
  },
  profiles: [
    {
      key: "acme.example.COORDINATOR",
      label: "Coordinator",
      description: "Coordinates all items.",
      grants: [
        {
          key: "acme.example.item.read.all",
          object: "acme.example.item",
          actions: ["read"],
          scope: "all",
        },
        {
          key: "acme.example.item.write.all",
          object: "acme.example.item",
          actions: ["update"],
          scope: "all",
        },
        {
          key: "acme.example.asset.read.all",
          object: "acme.example.asset",
          actions: ["read"],
          scope: "all",
        },
      ],
    },
  ],
};
