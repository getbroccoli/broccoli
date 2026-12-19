import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { ASSET_CUSTOM_FIELDS } from "./assetCustomFields";
import { ASSET_RECORD_TYPE } from "./names";
import { CATALOG } from "./pageParts";

const ASSET_ID = { $state: "/route/asset/id" };
const THIS_ASSET = { recordType: ASSET_RECORD_TYPE, recordId: ASSET_ID };

/** One asset as its holder or their manager reads it: support, files and details, nothing else. */
export const myAssetPage: AppPageDeclaration = {
  path: "/my-inventory/:asset",
  frame: "app",
  params: { asset: { recordType: ASSET_RECORD_TYPE, field: "tag" } },
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: { $state: "/route/asset/title" } },
        slots: { side: ["details"] },
        children: ["support", "files"],
      },
      support: {
        type: "Section",
        props: { title: "Support" },
        children: ["supportFrom", "instructions", "contact", "manuals"],
      },
      supportFrom: { type: "Text", props: { text: "From the model" }, children: [] },
      instructions: {
        type: "Markdown",
        props: { ...THIS_ASSET, field: "supportInstructions" },
        children: [],
      },
      contact: {
        type: "Field",
        props: { ...THIS_ASSET, field: "supportContact" },
        children: [],
      },
      manuals: {
        type: "Button",
        props: { label: "Manuals on the model page", variant: "secondary" },
        on: {
          press: {
            action: "call",
            params: {
              name: "inventory.openAssetModel",
              values: { assetId: ASSET_ID },
              then: {
                navigate: {
                  page: "/inventory/models/:model",
                  params: { model: { $result: "model" } },
                },
              },
            },
          },
        },
        children: [],
      },
      files: { type: "Section", props: { title: "Files" }, children: ["attachments"] },
      attachments: { type: "Attachments", props: THIS_ASSET, children: [] },
      details: {
        type: "RecordDetail",
        props: {
          ...THIS_ASSET,
          fields: [
            "status",
            "holderSince",
            "tag",
            "serialNumber",
            "condition",
            ...ASSET_CUSTOM_FIELDS.map(({ id }) => id),
            "warrantyUntil",
          ],
        },
        children: [],
      },
    },
  },
};
