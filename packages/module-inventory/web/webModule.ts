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
] as const satisfies readonly WebModulePage[];

/** The labels print page. The catalogue itself stays a JSON app page. */
export const inventoryWebModule: WebModuleDefinition<typeof labelsPages> = defineWebModule({
  id: "inventory",
  webSdkRange: broccoli.webSdk,
  parts: {},
  pages: labelsPages,
  cache: { possibleTypes: introspection.possibleTypes, typePolicies, connectionTypes },
});
