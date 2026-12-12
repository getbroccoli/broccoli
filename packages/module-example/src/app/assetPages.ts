import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

const CATALOG = "^0.1.22";

/** The asset's name, written to `/form/name`. */
const NAME_FORM = {
  type: "InputForm",
  props: {
    state: { $bindState: "/form" },
    inputs: [{ name: "name", label: "Name", kind: "text" }],
  },
  children: [],
};

/** Save: calls `action` with the name and `values`, then opens the asset under its saved name. */
function saveName(action: string, values: Record<string, unknown>) {
  return {
    type: "Button",
    props: { label: "Save", variant: "primary" },
    on: {
      press: {
        action: "call",
        params: {
          name: action,
          values: { ...values, name: { $state: "/form/name" } },
          then: { navigate: { page: "/assets/:asset", params: { asset: { $result: "name" } } } },
        },
      },
    },
    children: [],
  };
}

/** The assets, with a button that adds one in a dialog and stays on the list; a row opens the asset. */
const assetsPage: AppPageDeclaration = {
  path: "/assets",
  frame: "app",
  menu: { label: "Assets", position: 20 },
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Assets", subtitle: "What we look after." },
        children: ["list", "newAsset"],
      },
      new: {
        type: "Button",
        props: {
          label: "New asset",
          requires: { recordType: "acme.example.Asset", access: "create" },
        },
        on: {
          press: { action: "setState", params: { statePath: "/dialog/newAsset", value: true } },
        },
        children: [],
      },
      newAsset: {
        type: "Dialog",
        props: {
          title: "New asset",
          open: { $bindState: "/dialog/newAsset" },
          form: { $bindState: "/form" },
        },
        slots: { actions: ["save"] },
        children: ["form"],
      },
      form: NAME_FORM,
      save: {
        type: "Button",
        props: { label: "Save", variant: "primary" },
        on: {
          press: {
            action: "call",
            params: { name: "acme.example.addAsset", values: { name: { $state: "/form/name" } } },
          },
        },
        children: [],
      },
      list: {
        type: "RecordList",
        slots: { actions: ["new"] },
        props: {
          recordType: "acme.example.Asset",
          columns: ["name"],
          selection: { $bindState: "/selected/asset" },
          selectionField: "name",
        },
        on: {
          select: {
            action: "navigate",
            params: { page: "/assets/:asset", params: { asset: { $state: "/selected/asset" } } },
          },
        },
        children: [],
      },
    },
  },
};

/** A name for a new asset; Save adds it and opens it. */
const newAssetPage: AppPageDeclaration = {
  path: "/assets/new",
  frame: "app",
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "New asset" }, children: ["form", "save"] },
      form: NAME_FORM,
      save: saveName("acme.example.addAsset", {}),
    },
  },
};

/**
 * One asset, found by its name: its items, and beside them its details and a title that saves as you go. A
 * Coordinator, who may not change assets, sees the refusal.
 */
const assetPage: AppPageDeclaration = {
  path: "/assets/:asset",
  frame: "app",
  params: { asset: { recordType: "acme.example.Asset", field: "name" } },
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: { $state: "/route/asset/title" }, titleField: "name" },
        slots: { side: ["facts", "title"] },
        children: ["items"],
      },
      items: {
        type: "RecordList",
        props: {
          recordType: "acme.example.Item",
          columns: ["reference", "points", "status", "assignee", "date"],
          filter: [{ field: "asset", equals: { $state: "/route/asset/id" } }],
          views: [
            { name: "All items" },
            { name: "Open items", filter: [{ field: "status", in: ["planned", "active"] }] },
          ],
          toolbar: true,
          optionalColumns: ["members"],
          checkField: "done",
          checkState: { $bindState: "/checked" },
          selection: { $bindState: "/selected/item" },
          selectionField: "reference",
        },
        on: {
          check: {
            action: "call",
            params: {
              name: "acme.example.updateItem",
              values: {
                itemId: { $state: "/checked/id" },
                done: { $state: "/checked/value" },
              },
            },
          },
          select: {
            action: "navigate",
            params: { page: "/items/:item", params: { item: { $state: "/selected/item" } } },
          },
        },
        children: [],
      },
      facts: {
        type: "RecordDetail",
        props: {
          recordType: "acme.example.Asset",
          recordId: { $state: "/route/asset/id" },
          fields: ["pointsDone", "pointsTotal", "custom.warrantyEnd", "custom.purchasedOn"],
        },
        children: [],
      },
      title: {
        type: "RecordForm",
        props: {
          recordType: "acme.example.Asset",
          recordId: { $state: "/route/asset/id" },
          fields: ["name"],
          state: { $bindState: "/edit/title" },
        },
        on: {
          change: {
            action: "call",
            params: {
              name: "acme.example.renameAsset",
              values: {
                assetId: { $state: "/route/asset/id" },
                name: { $state: "/edit/title/name" },
              },
              then: {
                navigate: { page: "/assets/:asset", params: { asset: { $result: "name" } } },
              },
            },
          },
        },
        children: [],
      },
    },
  },
};

export const assetPages = [assetsPage, newAssetPage, assetPage];
