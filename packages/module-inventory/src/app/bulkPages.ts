import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { ASSET_RECORD_TYPE } from "./names";
import { CATALOG } from "./pageParts";

/**
 * The pages that change the ticked assets, as checked addresses. The web module draws each at the
 * same path; these specs exist so a navigate there is allowed and an unreadable asset is refused.
 */
export const bulkPages: AppPageDeclaration[] = [
  bulkPage("/inventory/hand-out/:assets", "Hand out assets"),
  bulkPage("/inventory/take-back/:assets", "Take back assets"),
  bulkPage("/inventory/set-location/:assets", "Set location"),
];

function bulkPage(path: string, title: string): AppPageDeclaration {
  return {
    path,
    frame: "app",
    params: { assets: { recordType: ASSET_RECORD_TYPE, many: true } },
    catalog: CATALOG,
    spec: {
      root: "page",
      elements: { page: { type: "Page", props: { title }, children: [] } },
    },
  };
}
