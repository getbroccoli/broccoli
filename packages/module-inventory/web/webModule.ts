import {
  defineWebModule,
  type WebModuleDefinition,
  type WebModulePage,
} from "@getbroccoli/web-sdk/module";
import { lazyRouteComponent } from "@getbroccoli/web-sdk/router";

import { broccoli } from "../package.json";
import introspection from "./__generated__/possible-types";
import { connectionTypes, typePolicies } from "./__generated__/type-policies";
import { HeldAssetsWarning } from "./HeldAssetsWarning";
import { t } from "./i18n";

/**
 * Inventory's pages, loaded when one opens. The app types its router from them, so the definition
 * below declares its type instead of inferring it.
 */
const inventoryPages = [
  {
    frame: "app",
    path: "/inventory/setup",
    component: lazyRouteComponent(() => import("./Setup/SetupPage"), "SetupPage"),
  },
  {
    frame: "app",
    path: "/inventory/labels/$assets",
    component: lazyRouteComponent(() => import("./LabelsPage/LabelsPage"), "LabelsPage"),
  },
  {
    frame: "app",
    path: "/inventory/hand-out/$assets",
    component: lazyRouteComponent(() => import("./BulkChange/BulkChangePage"), "HandOutAssetsPage"),
  },
  {
    frame: "app",
    path: "/inventory/take-back/$assets",
    component: lazyRouteComponent(
      () => import("./BulkChange/BulkChangePage"),
      "TakeBackAssetsPage",
    ),
  },
  {
    frame: "app",
    path: "/inventory/set-location/$assets",
    component: lazyRouteComponent(() => import("./BulkChange/BulkChangePage"), "SetLocationPage"),
  },
  {
    frame: "settings",
    path: "/inventory",
    component: lazyRouteComponent(
      () => import("./Settings/InventorySettingsPage"),
      "InventorySettingsPage",
    ),
  },
] as const satisfies readonly WebModulePage[];

/** Setup, the labels print page, the bulk change pages and Settings › Inventory. The catalogue itself stays a JSON app page. */
export const inventoryWebModule: WebModuleDefinition<typeof inventoryPages> = defineWebModule({
  id: "inventory",
  webSdkRange: broccoli.webSdk,
  parts: {
    settingsMenu: [
      {
        to: "/settings/inventory",
        label: t("settings.inventory.title"),
        operation: "inventory.MANAGE_CATEGORIES",
      },
    ],
    personRemoval: HeldAssetsWarning,
    agent: {
      toolLabels: {
        inventory_list_my_assets: t("agent.listMyAssets"),
        inventory_find_assets: t("agent.findAssets"),
      },
    },
  },
  pages: inventoryPages,
  cache: { possibleTypes: introspection.possibleTypes, typePolicies, connectionTypes },
});
