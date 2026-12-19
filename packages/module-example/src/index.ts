import type { Logger } from "@getbroccoli/sdk";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { Notifications } from "@getbroccoli/sdk/notifications";
import {
  defineModule,
  type ModuleDependencies,
  type ModuleOptionDeclarations,
  type ModuleOptionsContribution,
} from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";
import type { ModulePermissions } from "@getbroccoli/sdk/security";

import { itemAgentTools } from "./agent/itemTools";
import {
  boardPage,
  ITEM_RECORD_TYPE,
  itemsProcess,
  exampleReset,
  exampleDemo,
  emailAssignee,
  itemAssignedEmail,
  itemActions,
  itemPage,
  itemUpdated,
  notesPage,
  reviewPage,
  reviewProcess,
  itemRecordType,
  itemPrivacyActions,
  itemProblemEmail,
  reassignPage,
  requestActions,
  requestPage,
  requestProcess,
  setItemStatus,
  updateItem,
  saveItem,
  assetRecordType,
  assetActions,
  createAssets,
  createItems,
  assetPages,
  itemPages,
  checklistPage,
  checklistProcess,
  warrantyPage,
  warrantyProcess,
} from "./app";
// eslint-disable-next-line broccoliImports/import-rules -- the package's own manifest, outside its source folders.
import manifest from "../broccoli-module.json" with { type: "json" };
import { exampleMigrations } from "./migrations";

// Public values.
export { ITEM_SHARED_VALUES, itemRecordType, assetRecordType } from "./app";
export { exampleMigrations } from "./migrations";

/** What the module takes from Broccoli; the API always gives a logger, tests may leave it out. */
type ExampleDependencies = Pick<ModuleDependencies, "orm"> & {
  employees: Employees;
  records: Records;
  logger?: Logger;
  notifications?: Notifications;
};

export const exampleModule = defineModule({
  id: manifest.id,
  version: manifest.version,
  sdkRange: manifest.sdk,
  dependsOn: manifest.dependsOn,
  create: ({ orm, employees, records, logger, notifications }: ExampleDependencies) => {
    const items = { ...itemRecordType(orm), create: createItems(employees, records) };
    return {
      name: manifest.id,
      recordTypes: {
        "acme.example.Asset": { ...assetRecordType(orm), create: createAssets },
        [ITEM_RECORD_TYPE]: items,
      },
      permissions: EXAMPLE_PERMISSIONS,
      options: EXAMPLE_OPTIONS,
      parts: {
        demo: exampleDemo,
        reset: exampleReset(records),
        agentTools: itemAgentTools(records),
      },
      processes: [itemsProcess, reviewProcess, requestProcess, checklistProcess, warrantyProcess],
      processActions: {
        ...itemActions(employees, records, logger),
        "acme.example.setItemStatus": setItemStatus(records),
        ...requestActions(records),
      },
      triggeringEvents: { "acme.example.item_updated": itemUpdated },
      pages: [
        boardPage,
        itemPage,
        reassignPage,
        notesPage,
        reviewPage,
        requestPage,
        checklistPage,
        warrantyPage,
      ],
      appPages: [...assetPages, ...itemPages],
      pageActions: {
        ...assetActions(records),
        ...updateItem(employees, records),
        ...saveItem(records, logger),
        ...itemPrivacyActions(records),
        ...emailAssignee(records, notifications),
      },
      emailTemplates: {
        "acme.example.item_problem": itemProblemEmail(orm, employees),
        "acme.example.item_assigned": itemAssignedEmail(orm),
      },
    };
  },
});

/** The package's server entry: the module and its migrations, as a server composes them. */
export default { definition: exampleModule, migrations: exampleMigrations };

const EXAMPLE_OPTION_DECLARATIONS = {
  keyPrefix: {
    kind: "text",
    label: "Key prefix",
    description: "2 to 5 capital letters.",
    pattern: "[A-Z]{2,5}",
    maxLength: 5,
    default: "ISS",
  },
  startNumber: { kind: "integer", label: "Start number", min: 1, default: 1 },
} as const satisfies ModuleOptionDeclarations;

/** Settings › Example; the start number never goes lower, so a refusal needs no data. */
const EXAMPLE_OPTIONS: ModuleOptionsContribution<typeof EXAMPLE_OPTION_DECLARATIONS> = {
  label: "Example",
  declared: EXAMPLE_OPTION_DECLARATIONS,
  changedBy: ["acme.example.COORDINATOR"],
  refuseChange: (_tx, { previous, next }) =>
    Promise.resolve(
      next.startNumber < previous.startNumber
        ? `The start number can't go lower than ${previous.startNumber}.`
        : null,
    ),
};

const EXAMPLE_PERMISSIONS: ModulePermissions = {
  grants: {
    EMPLOYEE: [
      {
        key: "acme.example.item.read.self",
        object: "acme.example.item",
        actions: ["read"],
        scope: "self",
      },
      {
        key: "acme.example.item.read.own_unshared",
        object: "acme.example.item",
        actions: ["read"],
        scope: "self",
        onlyRecords: { shared: ["false"] },
      },
      {
        key: "acme.example.item.read.reports",
        object: "acme.example.item",
        actions: ["read"],
        scope: "all_reports",
      },
    ],
  },
  profiles: [
    {
      key: "acme.example.COORDINATOR",
      label: "Coordinator",
      description: "Views and updates shared items across assignees.",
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
          fields: [
            "asset",
            "assignee",
            "done",
            "members",
            "notes",
            "points",
            "reference",
            "status",
          ],
        },
        {
          key: "acme.example.asset.read.all",
          object: "acme.example.asset",
          actions: ["read"],
          scope: "all",
        },
      ],
    },
    {
      key: "acme.example.ASSET_MANAGER",
      label: "Asset manager",
      description: "Adds and renames assets.",
      grants: [
        {
          key: "acme.example.asset.manage.all",
          object: "acme.example.asset",
          actions: ["read", "update", "create"],
          scope: "all",
          // Every field of its own records, the Settings fields admins add included.
          fields: "*",
        },
      ],
    },
    {
      key: "acme.example.ITEM_OWNER",
      label: "Item owner",
      description:
        "Creates items for themselves and edits items assigned to them. Deletes their own unshared items.",
      grants: [
        {
          key: "acme.example.item.own_unshared",
          object: "acme.example.item",
          actions: ["create", "read", "update", "delete"],
          scope: "self",
          fields: "*",
          onlyRecords: { shared: ["false"] },
        },
        {
          key: "acme.example.item.own_update",
          object: "acme.example.item",
          actions: ["update"],
          scope: "self",
          fields: "*",
        },
      ],
    },
    {
      key: "acme.example.FINANCE",
      label: "Finance",
      description: "Reads everyone's bank details.",
      grants: [],
      coreGrants: [
        {
          key: "acme.example.bank_account.read.all",
          object: "bank_account",
          actions: ["read"],
          scope: "all",
        },
      ],
    },
  ],
};
