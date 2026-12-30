import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { ASSET_RECORD_TYPE, MODEL_RECORD_TYPE, SETUP_PATH } from "./names";
import { NEW_ASSET } from "./newAssetPage";
import { CATALOG, newRecordDialog, openDialogButton } from "./pageParts";

/** An assigned asset whose return date has passed: before today, not on it. */
export const OVERDUE = [
  { field: "status", in: ["ASSIGNED"] },
  { field: "returnBy", from: null, to: "$today" },
  { field: "returnBy", notIn: ["$today"] },
];

/** An asset whose holder's latest employment has an end date, past or future. */
export const HOLDER_LEAVING = [{ field: "leavingOn", isEmpty: false }];

/** The catalogue, for inventory managers: every asset in one tab, every model in the other. */
export const inventoryPage: AppPageDeclaration = {
  path: "/inventory",
  frame: "app",
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: {
          title: "Inventory",
          subtitle: "Every asset the company owns: who holds it and where it is.",
        },
        children: ["tabs", "assetDialog", "modelDialog"],
      },
      tabs: { type: "Tabs", props: {}, children: ["mineTab", "assetsTab", "modelsTab"] },
      mineTab: { type: "Tab", props: { label: "My assets", page: "/my-inventory" }, children: [] },
      assetsTab: { type: "Tab", props: { label: "Assets", count: true }, children: ["assets"] },
      modelsTab: { type: "Tab", props: { label: "Models", count: true }, children: ["models"] },
      assets: {
        type: "RecordList",
        props: {
          recordType: ASSET_RECORD_TYPE,
          columns: ["title", "category", "status", "holder", "returnBy", "location"],
          optionalColumns: [
            "tag",
            "model",
            "serialNumber",
            "condition",
            "reservedFor",
            "reservedFrom",
            "purchaseDate",
            "warrantyUntil",
          ],
          views: [
            { name: "All" },
            { name: "In stock", filter: [{ field: "status", in: ["IN_STOCK"] }] },
            {
              name: "Reserved",
              filter: [{ field: "status", in: ["RESERVED"] }],
              order: { field: "reservedFrom", direction: "ASC" },
              columns: ["title", "category", "reservedFor", "reservedFrom", "location"],
            },
            { name: "Assigned", filter: [{ field: "status", in: ["ASSIGNED"] }] },
            { name: "Overdue", filter: OVERDUE },
            {
              name: "Holder leaving",
              filter: HOLDER_LEAVING,
              order: { field: "leavingOn", direction: "ASC" },
              columns: ["title", "category", "holder", "leavingOn"],
            },
          ],
          empty: "No assets yet.",
          importButton: true,
          toolbar: true,
          filterBar: true,
          selection: { $bindState: "/selected/asset" },
          bulkSelection: { $bindState: "/bulk/assets" },
        },
        slots: {
          actions: ["newAsset"],
          bulkActions: ["handOutAssets", "takeBackAssets", "setLocation", "printLabels"],
          menu: ["setUp"],
        },
        on: {
          select: {
            action: "navigate",
            params: {
              page: "/inventory/assets/:asset",
              params: { asset: { $state: "/selected/asset" } },
            },
          },
        },
        children: [],
      },
      handOutAssets: bulkButton("Hand out", "/inventory/hand-out/:assets"),
      takeBackAssets: bulkButton("Take back", "/inventory/take-back/:assets"),
      setLocation: bulkButton("Set location", "/inventory/set-location/:assets"),
      printLabels: bulkButton("Print labels", "/inventory/labels/:assets", "Printer"),
      setUp: {
        type: "Button",
        props: {
          label: "Set up inventory",
          icon: "Package",
          requires: { recordType: MODEL_RECORD_TYPE, access: "create" },
        },
        on: { press: { action: "navigate", params: { page: SETUP_PATH } } },
        children: [],
      },
      newAsset: openDialogButton("New asset", ASSET_RECORD_TYPE, "/dialog/asset", "secondary"),
      ...newRecordDialog(NEW_ASSET),
      models: {
        type: "RecordList",
        props: {
          recordType: MODEL_RECORD_TYPE,
          columns: ["name", "manufacturer", "category", "assets"],
          selection: { $bindState: "/selected/model" },
          empty: "No models yet.",
        },
        slots: { actions: ["newModel"] },
        on: {
          select: {
            action: "navigate",
            params: {
              page: "/inventory/models/:model",
              params: { model: { $state: "/selected/model" } },
            },
          },
        },
        children: [],
      },
      newModel: openDialogButton("New model", MODEL_RECORD_TYPE, "/dialog/model"),
      ...newRecordDialog({
        key: "model",
        title: "New model",
        recordType: MODEL_RECORD_TYPE,
        fields: ["name", "manufacturer", "category", "supportContact"],
        // An empty category is filed under Other, which a company can rename, so the hint does not name it.
        hints: { category: "Leave empty to sort it later." },
        page: "/inventory/models/:model",
        param: "model",
      }),
    },
  },
};

/** Opens `page` with the ticked assets. */
function bulkButton(label: string, page: string, icon?: string) {
  return {
    type: "Button",
    props: { label, ...(icon && { icon }), variant: "secondary" },
    on: {
      press: {
        action: "navigate",
        params: { page, params: { assets: { $state: "/bulk/assets" } } },
      },
    },
    children: [],
  };
}
