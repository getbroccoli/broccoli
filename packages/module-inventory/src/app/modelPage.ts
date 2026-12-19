import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { ASSET_RECORD_TYPE, MODEL_RECORD_TYPE } from "./names";
import { CATALOG } from "./pageParts";

const MODEL_ID = { $state: "/route/model/id" };
const THIS_MODEL = { recordType: MODEL_RECORD_TYPE, recordId: MODEL_ID };

/** One model: its details, support instructions and manuals; its assets; its history. */
export const modelPage: AppPageDeclaration = {
  path: "/inventory/models/:model",
  frame: "app",
  params: { model: { recordType: MODEL_RECORD_TYPE } },
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: { $state: "/route/model/title" }, titleField: "name" },
        slots: { actions: ["menu"] },
        children: ["tabs"],
      },
      menu: { type: "Menu", props: { label: "Model actions" }, children: ["delete"] },
      delete: {
        type: "Button",
        props: {
          label: "Delete",
          icon: "Trash",
          variant: "destructive",
          requires: { ...THIS_MODEL, access: "delete" },
        },
        on: {
          press: {
            action: "call",
            params: {
              name: "inventory.deleteModel",
              values: { modelId: MODEL_ID },
              then: { navigate: { page: "/inventory" } },
            },
          },
        },
        children: [],
      },
      tabs: { type: "Tabs", props: {}, children: ["detailsTab", "assetsTab", "historyTab"] },
      detailsTab: {
        type: "Tab",
        props: { label: "Details" },
        children: ["details", "instructions", "manualsSection"],
      },
      details: savedFields("details", ["name", "manufacturer", "category", "supportContact"]),
      instructions: savedFields("instructions", ["supportInstructions"]),
      manualsSection: { type: "Section", props: { title: "Manuals" }, children: ["manuals"] },
      manuals: { type: "Attachments", props: THIS_MODEL, children: [] },
      assetsTab: { type: "Tab", props: { label: "Assets", count: true }, children: ["assets"] },
      assets: {
        type: "RecordList",
        props: {
          recordType: ASSET_RECORD_TYPE,
          columns: ["title", "status", "holder", "returnBy", "location"],
          filter: [{ field: "model", equals: MODEL_ID }],
          selection: { $bindState: "/selected/asset" },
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
      historyTab: { type: "Tab", props: { label: "History" }, children: ["history"] },
      history: { type: "History", props: THIS_MODEL, children: [] },
    },
  },
};

/** The model's `fields` in a form that saves each change through Broccoli's field save. */
function savedFields(key: string, fields: string[]) {
  return {
    type: "RecordForm",
    props: { ...THIS_MODEL, fields, state: { $bindState: `/edit/${key}` } },
    on: { change: { action: "saveField" } },
    children: [],
  };
}
