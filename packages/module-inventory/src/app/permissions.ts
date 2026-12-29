import type { ModulePermissions } from "@getbroccoli/sdk/security";

import { ASSET, CATEGORY, HOLDING, MANAGE_CATEGORIES, MODEL } from "./names";

/** The profile the Inventory page asks for. */
export const MANAGER_PROFILE_KEY = "inventory.MANAGER";

/**
 * Everyone reads the assets they and their reports hold, and every model and category; an
 * Inventory manager keeps the whole catalogue.
 */
export const inventoryPermissions: ModulePermissions = {
  operations: [
    {
      key: MANAGE_CATEGORIES,
      label: "Inventory categories",
      description: "Add, rename, reorder and make inactive the categories of assets.",
    },
  ],
  grants: {
    EMPLOYEE: [
      { key: `${ASSET}.read.own`, object: ASSET, actions: ["read"], scope: "self" },
      { key: `${ASSET}.read.reports`, object: ASSET, actions: ["read"], scope: "all_reports" },
      { key: `${HOLDING}.read.own`, object: HOLDING, actions: ["read"], scope: "self" },
      { key: `${HOLDING}.read.reports`, object: HOLDING, actions: ["read"], scope: "all_reports" },
      { key: `${MODEL}.read.all`, object: MODEL, actions: ["read"], scope: "all" },
      { key: `${CATEGORY}.read.all`, object: CATEGORY, actions: ["read"], scope: "all" },
    ],
  },
  profiles: [
    {
      key: MANAGER_PROFILE_KEY,
      label: "Inventory manager",
      description: "Keeps the catalogue: adds, changes and deletes assets and models.",
      grants: [
        {
          key: `${ASSET}.manage.all`,
          object: ASSET,
          actions: ["create", "read", "update", "delete"],
          scope: "all",
          fields: "*",
        },
        {
          key: `${MODEL}.manage.all`,
          object: MODEL,
          actions: ["create", "read", "update", "delete"],
          scope: "all",
          fields: "*",
        },
        { key: `${HOLDING}.read.all`, object: HOLDING, actions: ["read"], scope: "all" },
        { key: `${CATEGORY}.read.all.manager`, object: CATEGORY, actions: ["read"], scope: "all" },
      ],
    },
  ],
};
