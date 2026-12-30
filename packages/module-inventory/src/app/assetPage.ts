import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import type { AssetStatus } from "../domain";
import { ASSET_CUSTOM_FIELDS } from "./assetCustomFields";
import { FREE_ASSET } from "./assetActions";
import { ASSET_RECORD_TYPE, HOLDING_RECORD_TYPE } from "./names";
import { CATALOG, deleteWithDialog } from "./pageParts";

const ASSET_ID = { $state: "/route/asset/id" };
const THIS_ASSET = { recordType: ASSET_RECORD_TYPE, recordId: ASSET_ID };
const OUT_OF_STOCK: AssetStatus[] = ["IN_REPAIR", "LOST", "RETIRED"];

/** Latest holder first: several can share a From day, so the time each was handed the asset decides. */
export const HOLDERS_ORDER = { field: "handedOutAt", direction: "DESC" } as const;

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
        slots: {
          actions: ["cancelReservation", "handOut", "takeBack", "menu"],
          side: ["state", "tag", "details", "location", "moreDetails", "labels", "notes"],
        },
        children: [
          "holdersSection",
          "files",
          "filesNote",
          "history",
          "handOutDialog",
          "takeBackDialog",
          "markLostDialog",
          "deleteDialog",
        ],
      },
      handOut: openWhen("Hand out", "handOut", ["IN_STOCK", "RESERVED"]),
      takeBack: openWhen("Take back", "takeBack", ["ASSIGNED"]),
      cancelReservation: buttonWhen(
        { label: "Cancel reservation", variant: "secondary" },
        ["RESERVED"],
        callAction("inventory.cancelReservation"),
      ),
      handOutDialog: dialog("Hand out", "handOut", ["handOutForm", "handOutNote"], ["handOutSave"]),
      handOutForm: holdingForm("handOut", {
        holder: "",
        from: "Empty: today. A later day reserves it.",
        returnBy: "For a loan. Empty: as reserved, or theirs until taken back.",
        conditionOut: "Leave empty if you didn’t check it.",
      }),
      handOutNote: note(
        "If you hand it to someone else who has joined Broccoli, they get an email when it becomes theirs.",
      ),
      handOutSave: callButton("Hand out", "primary", "inventory.handOut", {
        holder: { $state: "/form/handOut/holder" },
        from: { $state: "/form/handOut/from" },
        returnBy: { $state: "/form/handOut/returnBy" },
        conditionOut: { $state: "/form/handOut/conditionOut" },
      }),
      takeBackDialog: dialog(
        "Take back",
        "takeBack",
        ["takeBackForm", "takeBackNote"],
        ["markLost", "takeBackSave"],
      ),
      takeBackForm: holdingForm("takeBack", {
        until: "Empty: today.",
        conditionIn: "Leave empty if you didn’t check it.",
        location: "Empty: no location. An admin adds locations in Settings.",
      }),
      takeBackNote: note("Mark lost if it never came back."),
      markLost: {
        type: "Button",
        props: { label: "Mark lost", variant: "destructive" },
        on: { press: openDialog("markLost") },
        children: [],
      },
      takeBackSave: callButton("Take back", "primary", "inventory.takeBack", {
        outcome: "RETURNED",
        until: { $state: "/form/takeBack/until" },
        conditionIn: { $state: "/form/takeBack/conditionIn" },
        location: { $state: "/form/takeBack/location" },
      }),
      // Its own day: a refused one must show in the dialog on top, not in Take back under it.
      markLostDialog: dialog(
        "Mark this asset lost?",
        "markLost",
        ["markLostText", "markLostForm"],
        ["markLostConfirmed"],
      ),
      markLostText: {
        type: "Text",
        props: {
          text: "The asset becomes Lost, and its history keeps the last holder. If it turns up, set its status to In stock.",
        },
        children: [],
      },
      markLostForm: holdingForm("markLost", { until: "The day you noticed. Empty: today." }),
      markLostConfirmed: callButton("Mark lost", "destructive", "inventory.takeBack", {
        outcome: "LOST",
        until: { $state: "/form/markLost/until" },
      }),
      menu: {
        type: "Menu",
        props: { label: "Asset actions" },
        children: ["setStatus", "printLabel", "delete"],
      },
      setStatus: {
        type: "Menu",
        props: { label: "Set status", icon: "Cube" },
        children: ["toInStock", "toInRepair", "toLost", "toRetired"],
      },
      toInStock: statusButton("In stock", "IN_STOCK", "Package", OUT_OF_STOCK),
      toInRepair: statusButton("In repair", "IN_REPAIR", "Cube", ["IN_STOCK"]),
      toLost: statusButton("Lost", "LOST", "Info", ["IN_STOCK"]),
      toRetired: statusButton("Retired", "RETIRED", "X", ["IN_STOCK"]),
      // One id is a one-element list: a many param splits its segment on commas.
      printLabel: {
        type: "Button",
        props: { label: "Print label", icon: "Printer" },
        on: {
          press: {
            action: "navigate",
            params: { page: "/inventory/labels/:assets", params: { assets: ASSET_ID } },
          },
        },
        children: [],
      },
      ...deleteWithDialog({
        record: THIS_ASSET,
        title: "Delete this asset?",
        text: "Its files are deleted with it. This can't be undone.",
        action: "inventory.deleteAsset",
        values: { assetId: ASSET_ID },
        shownWhen: { ...THIS_ASSET, field: FREE_ASSET.field, values: FREE_ASSET.values },
      }),
      state: {
        type: "RecordDetail",
        props: {
          ...THIS_ASSET,
          fields: [
            "status",
            "holder",
            "holderSince",
            "reservedFor",
            "reservedFrom",
            "returnBy",
            "category",
          ],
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
      details: savedFields("details", ["model", "serialNumber"]),
      location: {
        type: "RecordForm",
        props: { ...THIS_ASSET, fields: ["location"], state: { $bindState: "/edit/location" } },
        on: {
          change: {
            action: "call",
            params: {
              name: "inventory.setAssetLocation",
              values: { assetId: ASSET_ID, location: { $state: "/edit/location/location" } },
            },
          },
        },
        children: [],
      },
      moreDetails: savedFields("moreDetails", [
        "condition",
        ...ASSET_CUSTOM_FIELDS.map(({ id }) => id),
        // Every field an admin added to assets in Settings.
        "custom.*",
        "purchaseDate",
        "purchasePrice",
        "warrantyUntil",
      ]),
      labels: { type: "Labels", props: THIS_ASSET, children: [] },
      notes: savedFields("notes", ["notes"], {
        hints: { notes: "The holder and their manager can't see notes." },
        // An image would join the attachments, which the holder reads.
        images: false,
      }),
      holdersSection: { type: "Section", props: { title: "Holders" }, children: ["holders"] },
      holders: {
        type: "RecordList",
        props: {
          recordType: HOLDING_RECORD_TYPE,
          columns: ["holder", "from", "heldUntil", "conditionChange", "returned"],
          filter: [{ field: "asset", equals: ASSET_ID }],
          order: HOLDERS_ORDER,
          empty: "No holders yet.",
        },
        children: [],
        slots: { actions: ["handOutFromHolders"] },
      },
      handOutFromHolders: openWhen("Hand out", "handOut", ["IN_STOCK", "RESERVED"], "secondary"),
      files: { type: "Attachments", props: THIS_ASSET, children: [] },
      // An invoice would show the price their page hides.
      filesNote: {
        type: "Text",
        props: { text: "The holder and their manager see the files added after the hand-out." },
        children: [],
      },
      history: { type: "History", props: THIS_ASSET, children: [] },
    },
  },
};

/** A Set status item: shown while the asset's status is one of `from`, to a viewer who may update it. */
function statusButton(label: string, status: AssetStatus, icon: string, from: AssetStatus[]) {
  return buttonWhen({ label, icon }, from, callAction("inventory.setAssetStatus", { status }));
}

/** A Button opening the dialog `key`, shown while the asset's status is one of `statuses`, to a viewer who may update it. */
function openWhen(label: string, key: string, statuses: AssetStatus[], variant = "primary") {
  return buttonWhen({ label, variant }, statuses, openDialog(key));
}

/** A Button shown while the asset's status is one of `statuses`, to a viewer who may update it. */
function buttonWhen(
  props: { label: string; icon?: string; variant?: string },
  statuses: AssetStatus[],
  press: unknown,
) {
  return {
    type: "Button",
    props: {
      ...props,
      requires: { ...THIS_ASSET, access: "update" },
      shownWhen: { ...THIS_ASSET, field: FREE_ASSET.field, values: statuses },
    },
    on: { press },
    children: [],
  };
}

/** Calls the action `name` on this asset. */
function callAction(name: string, values: Record<string, unknown> = {}) {
  return { action: "call", params: { name, values: { assetId: ASSET_ID, ...values } } };
}

function openDialog(key: string) {
  return { action: "setState", params: { statePath: `/dialog/${key}`, value: true } };
}

/** The dialog `key`: its form state at `/form/<key>`, opened by `/dialog/<key>`. */
function dialog(title: string, key: string, children: string[], actions: string[]) {
  return {
    type: "Dialog",
    props: { title, open: { $bindState: `/dialog/${key}` }, form: { $bindState: `/form/${key}` } },
    slots: { actions },
    children,
  };
}

/** A blank holding form of the hinted fields, in the dialog `key`'s form state. */
function holdingForm(key: string, hints: Record<string, string>) {
  return {
    type: "RecordForm",
    props: {
      recordType: HOLDING_RECORD_TYPE,
      fields: Object.keys(hints),
      state: { $bindState: `/form/${key}` },
      hints: Object.fromEntries(Object.entries(hints).filter(([, hint]) => hint)),
    },
    children: [],
  };
}

function note(text: string) {
  return { type: "Note", props: { text }, children: [] };
}

/** A Button calling `action` on this asset with `values`. */
function callButton(label: string, variant: string, action: string, values: object) {
  return {
    type: "Button",
    props: { label, variant },
    on: {
      press: {
        action: "call",
        params: { name: action, values: { assetId: ASSET_ID, ...values } },
      },
    },
    children: [],
  };
}

/** The asset's `fields` in a form that saves each change through Broccoli's field save. */
function savedFields(
  key: string,
  fields: string[],
  more?: { hints: Record<string, string>; images: boolean },
) {
  return {
    type: "RecordForm",
    props: { ...THIS_ASSET, fields, state: { $bindState: `/edit/${key}` }, ...more },
    on: { change: { action: "saveField" } },
    children: [],
  };
}
