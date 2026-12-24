import {
  defineWebModule,
  type WebModuleDefinition,
  type WebModulePage,
} from "@getbroccoli/web-sdk/module";
import { lazyRouteComponent } from "@getbroccoli/web-sdk/router";

// eslint-disable-next-line broccoliImports/import-rules -- the package's own metadata, outside its source folders.
import { broccoli } from "../package.json";
import introspection from "./__generated__/possible-types";
import { connectionTypes, typePolicies } from "./__generated__/type-policies";
import { HeldAssetsWarning } from "./HeldAssetsWarning";
import { t } from "./i18n";

/**
 * Inventory's pages, loaded when one opens. The app types its router from them, so the definition
 * below declares its type instead of inferring it.
 */
const labelsPages = [
  {
    frame: "app",
    path: "/inventory/labels/$assets",
    component: lazyRouteComponent(() => import("./LabelsPage/LabelsPage"), "LabelsPage"),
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

/** The labels print page, and Settings › Inventory. The catalogue itself stays a JSON app page. */
export const inventoryWebModule: WebModuleDefinition<typeof labelsPages> = defineWebModule({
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
  },
  pages: labelsPages,
  cache: { possibleTypes: introspection.possibleTypes, typePolicies, connectionTypes },
});
