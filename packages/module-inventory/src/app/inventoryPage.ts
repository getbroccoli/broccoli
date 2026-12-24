import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { ASSET_RECORD_TYPE, MODEL_RECORD_TYPE } from "./names";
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
  menu: {
    label: "Inventory",
    position: 40,
    icon: "package",
    section: "MANAGEMENT",
    requiresProfile: "MANAGER",
  },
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
      tabs: { type: "Tabs", props: {}, children: ["assetsTab", "modelsTab"] },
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
            "purchaseDate",
            "warrantyUntil",
          ],
          views: [
            { name: "All" },
            { name: "In stock", filter: [{ field: "status", in: ["IN_STOCK"] }] },
            { name: "Assigned", filter: [{ field: "status", in: ["ASSIGNED"] }] },
            { name: "Overdue", filter: OVERDUE },
            {
              name: "Holder leaving",
              filter: HOLDER_LEAVING,
              order: { field: "leavingOn", direction: "ASC" },
              columns: ["title", "category", "holder", "leavingOn"],
            },
          ],
          empty: "No assets yet. Add a model in Models first, then its assets here.",
          toolbar: true,
          filterBar: true,
          selection: { $bindState: "/selected/asset" },
          bulkSelection: { $bindState: "/bulk/assets" },
        },
        slots: { actions: ["newAsset"], bulkActions: ["printLabels"] },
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
      printLabels: {
        type: "Button",
        props: { label: "Print labels", icon: "Printer", variant: "secondary" },
        on: {
          press: {
            action: "navigate",
            params: {
              page: "/inventory/labels/:assets",
              params: { assets: { $state: "/bulk/assets" } },
            },
          },
        },
        children: [],
      },
      newAsset: openDialogButton("New asset", ASSET_RECORD_TYPE, "/dialog/asset"),
      ...newRecordDialog({
        key: "asset",
        title: "New asset",
        recordType: ASSET_RECORD_TYPE,
        fields: ["model", "tag", "serialNumber", "location", "purchaseDate", "purchasePrice"],
        hints: {
          model: "Not listed? Add it in Models first.",
          tag: "Leave empty for the next number.",
        },
        action: "inventory.addAsset",
        page: "/inventory/assets/:asset",
        param: "asset",
      }),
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
        action: "inventory.addModel",
        page: "/inventory/models/:model",
        param: "model",
      }),
    },
  },
};
