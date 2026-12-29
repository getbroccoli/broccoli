import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { ASSET_RECORD_TYPE } from "./names";
import { CATALOG, newRecordForm, type NewRecordFormOptions } from "./pageParts";

/** The form that adds an asset, in the catalogue's dialog and on its own page. */
export const NEW_ASSET: NewRecordFormOptions = {
  key: "asset",
  title: "New asset",
  recordType: ASSET_RECORD_TYPE,
  fields: ["model", "tag", "serialNumber", "location", "purchaseDate", "purchasePrice"],
  hints: {
    model: "Not listed? Add it in Models first.",
    tag: "Leave empty for the next number.",
  },
  page: "/inventory/assets/:asset",
  param: "asset",
};

/** A page that adds an asset, opened where the catalogue's dialog is out of reach: when setup ends. */
export const newAssetPage: AppPageDeclaration = {
  path: "/inventory/new-asset",
  frame: "app",
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: NEW_ASSET.title },
        children: ["assetForm", "assetSave"],
      },
      ...newRecordForm(NEW_ASSET),
    },
  },
};
