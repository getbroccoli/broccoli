import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { ASSET_RECORD_TYPE } from "./names";
import { CATALOG } from "./pageParts";

/**
 * The labels print page as a checked address. The web module draws the sheet at the same path;
 * this spec exists so a navigate to it is allowed and so opening it refuses an unreadable asset.
 */
export const labelsPage: AppPageDeclaration = {
  path: "/inventory/labels/:assets",
  frame: "app",
  params: { assets: { recordType: ASSET_RECORD_TYPE, many: true } },
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Print labels" }, children: [] },
    },
  },
};
