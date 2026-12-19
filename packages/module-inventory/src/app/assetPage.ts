import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import type { AssetStatus } from "../domain";
import { ASSET_CUSTOM_FIELDS } from "./assetCustomFields";
import { STATUS_SETTABLE_ASSET } from "./assetActions";
import { ASSET_RECORD_TYPE, HOLDING_RECORD_TYPE } from "./names";
import { CATALOG } from "./pageParts";

const ASSET_ID = { $state: "/route/asset/id" };
const THIS_ASSET = { recordType: ASSET_RECORD_TYPE, recordId: ASSET_ID };
const OUT_OF_STOCK: AssetStatus[] = ["IN_REPAIR", "LOST", "RETIRED"];

/** One asset: who held it, its files and history, and beside them its details, saved as they change. */
export const assetPage: AppPageDeclaration = {
  path: "/inventory/assets/:asset",
  frame: "app",
  params: { asset: { recordType: ASSET_RECORD_TYPE } },
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: { $state: "/route/asset/title" } },
        slots: { actions: ["menu"], side: ["state", "tag", "details", "labels", "notes"] },
        children: ["holdersSection", "filesSection", "history"],
      },
      menu: {
        type: "Menu",
        props: { label: "Asset actions" },
        children: ["setStatus", "delete"],
      },
      setStatus: {
        type: "Menu",
        props: { label: "Set status", icon: "ArrowsClockwise" },
        children: ["toInStock", "toInRepair", "toLost", "toRetired"],
      },
      toInStock: statusButton("In stock", "IN_STOCK", OUT_OF_STOCK),
      toInRepair: statusButton("In repair", "IN_REPAIR", ["IN_STOCK"]),
      toLost: statusButton("Lost", "LOST", ["IN_STOCK"]),
      toRetired: statusButton("Retired", "RETIRED", ["IN_STOCK"]),
      delete: {
        type: "Button",
        props: {
          label: "Delete",
          icon: "Trash",
          variant: "destructive",
          requires: { ...THIS_ASSET, access: "delete" },
        },
        on: {
          press: {
            action: "call",
            params: {
              name: "inventory.deleteAsset",
              values: { assetId: ASSET_ID },
              then: { navigate: { page: "/inventory" } },
            },
          },
        },
        children: [],
      },
      state: {
        type: "RecordDetail",
        props: {
          ...THIS_ASSET,
          fields: ["status", "holder", "holderSince", "returnBy", "category"],
        },
        children: [],
      },
      tag: {
        type: "RecordForm",
        props: { ...THIS_ASSET, fields: ["tag"], state: { $bindState: "/edit/tag" } },
        on: {
          change: {
            action: "call",
            params: {
              name: "inventory.setAssetTag",
              values: { assetId: ASSET_ID, tag: { $state: "/edit/tag/tag" } },
            },
          },
        },
        children: [],
      },
      details: savedFields("details", [
        "model",
        "serialNumber",
        "condition",
        ...ASSET_CUSTOM_FIELDS.map(({ id }) => id),
        "purchaseDate",
        "purchasePrice",
        "warrantyUntil",
      ]),
      labels: { type: "Labels", props: THIS_ASSET, children: [] },
      notes: savedFields("notes", ["notes"]),
      holdersSection: { type: "Section", props: { title: "Holders" }, children: ["holders"] },
      holders: {
        type: "RecordList",
        props: {
          recordType: HOLDING_RECORD_TYPE,
          columns: ["holder", "from", "until", "conditionOut", "conditionIn"],
          filter: [{ field: "asset", equals: ASSET_ID }],
          order: { field: "from", direction: "DESC" },
          empty: "Nobody has held this asset yet.",
        },
        children: [],
      },
      filesSection: { type: "Section", props: { title: "Files" }, children: ["files"] },
      files: { type: "Attachments", props: THIS_ASSET, children: [] },
      history: { type: "History", props: THIS_ASSET, children: [] },
    },
  },
};

/** A Set status item: shown while the asset's status is one of `from`, to a viewer who may update it. */
function statusButton(label: string, status: AssetStatus, from: AssetStatus[]) {
  return {
    type: "Button",
    props: {
      label,
      requires: { ...THIS_ASSET, access: "update" },
      shownWhen: { ...THIS_ASSET, field: STATUS_SETTABLE_ASSET.field, values: from },
    },
    on: {
      press: {
        action: "call",
        params: { name: "inventory.setAssetStatus", values: { assetId: ASSET_ID, status } },
      },
    },
    children: [],
  };
}

/** The asset's `fields` in a form that saves each change through Broccoli's field save. */
function savedFields(key: string, fields: string[]) {
  return {
    type: "RecordForm",
    props: { ...THIS_ASSET, fields, state: { $bindState: `/edit/${key}` } },
    on: { change: { action: "saveField" } },
    children: [],
  };
}
