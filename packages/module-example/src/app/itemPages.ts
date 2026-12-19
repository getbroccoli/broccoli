import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { STARTABLE_ITEM } from "./updateItem";

const CATALOG = "^0.1.7";

/**
 * One item, found by its reference, with its date and the fields that save on change beside, an
 * Edit button, and a Start button while it is planned.
 */
const itemPage: AppPageDeclaration = {
  path: "/items/:item",
  frame: "app",
  params: { item: { recordType: "acme.example.Item", field: "reference" } },
  catalog: "^0.1.49",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: {
          title: { $state: "/route/item/title" },
          titleField: "reference",
        },
        slots: {
          actions: ["start", "edit"],
          side: ["detail", "cost", "points", "status", "assignee", "asset", "location", "members"],
        },
        children: ["history"],
      },
      edit: {
        type: "Button",
        props: {
          label: "Edit",
          requires: {
            recordType: "acme.example.Item",
            recordId: { $state: "/route/item/id" },
            access: "update",
          },
        },
        on: {
          press: {
            action: "navigate",
            params: {
              page: "/items/:item/edit",
              params: { item: { $state: "/route/item/title" } },
            },
          },
        },
        children: [],
      },
      start: {
        type: "Button",
        props: {
          label: "Start",
          variant: "secondary",
          shownWhen: { ...STARTABLE_ITEM, recordId: { $state: "/route/item/id" } },
          requires: {
            recordType: "acme.example.Item",
            recordId: { $state: "/route/item/id" },
            access: "update",
          },
        },
        on: {
          press: {
            action: "call",
            params: {
              name: "acme.example.startItem",
              values: { itemId: { $state: "/route/item/id" } },
            },
          },
        },
        children: [],
      },
      detail: {
        type: "RecordDetail",
        props: {
          recordType: "acme.example.Item",
          recordId: { $state: "/route/item/id" },
          fields: ["date", "assetName"],
        },
        children: [],
      },
      history: {
        type: "History",
        props: {
          recordType: "acme.example.Item",
          recordId: { $state: "/route/item/id" },
        },
        children: [],
      },
      cost: savedFieldForm("cost"),
      location: savedFieldForm("location"),
      points: itemFieldForm("points"),
      status: itemFieldForm("status"),
      assignee: itemFieldForm("assignee"),
      asset: itemFieldForm("asset"),
      members: itemFieldForm("members"),
    },
  },
};

/** One field of the item in a form that saves each valid change through Broccoli's field save. */
function savedFieldForm(field: "cost" | "location") {
  return {
    type: "RecordForm",
    props: {
      recordType: "acme.example.Item",
      recordId: { $state: "/route/item/id" },
      fields: [field],
      state: { $bindState: `/edit/${field}` },
    },
    on: { change: { action: "saveField" } },
    children: [],
  };
}

/** One field of the item in a form that saves each change as the person makes it. */
function itemFieldForm(field: "points" | "status" | "assignee" | "asset" | "members") {
  return {
    type: "RecordForm",
    props: {
      recordType: "acme.example.Item",
      recordId: { $state: "/route/item/id" },
      fields: [field],
      state: { $bindState: `/edit/${field}` },
    },
    on: {
      change: {
        action: "call",
        params: {
          name: "acme.example.updateItem",
          values: {
            itemId: { $state: "/route/item/id" },
            [field]: { $state: `/edit/${field}/${field}` },
          },
        },
      },
    },
    children: [],
  };
}

/** One item's edit page: a form that saves every field at once when Save is pressed. */
const itemEditPage: AppPageDeclaration = {
  path: "/items/:item/edit",
  frame: "app",
  params: { item: { recordType: "acme.example.Item", field: "reference" } },
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Edit item", titleField: "reference" },
        children: ["form"],
      },
      form: {
        type: "RecordForm",
        props: {
          recordType: "acme.example.Item",
          recordId: { $state: "/route/item/id" },
          fields: ["reference", "status", "points", "notes"],
          state: { $bindState: "/edit/item" },
          save: "on_button",
        },
        on: {
          save: {
            action: "call",
            params: {
              name: "acme.example.saveItem",
              values: {
                itemId: { $state: "/route/item/id" },
                reference: { $state: "/edit/item/reference" },
                status: { $state: "/edit/item/status" },
                points: { $state: "/edit/item/points" },
                notes: { $state: "/edit/item/notes" },
              },
              then: {
                navigate: { page: "/items/:item", params: { item: { $result: "reference" } } },
              },
            },
          },
        },
        children: [],
      },
    },
  },
};

/** An Item list with views, a filter bar and bulk link set, beside an Asset tab without a port count, for QA. */
const itemListPage: AppPageDeclaration = {
  path: "/all-items",
  frame: "app",
  menu: {
    label: "All items",
    position: 10,
    icon: "list-checks",
    section: "MANAGEMENT",
    requiresProfile: "COORDINATOR",
  },
  catalog: "^0.1.38",
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "All items" }, children: ["tabs"] },
      tabs: { type: "Tabs", props: {}, children: ["itemsTab", "assetsTab"] },
      itemsTab: {
        type: "Tab",
        props: { label: "Items", count: true, hideWhenEmpty: true },
        children: ["items"],
      },
      assetsTab: { type: "Tab", props: { label: "Assets", count: true }, children: ["assets"] },
      items: {
        type: "RecordList",
        props: {
          recordType: "acme.example.Item",
          columns: [
            "reference",
            "asset",
            "assetName",
            "location",
            "assignee",
            "status",
            "date",
            "cost",
          ],
          views: [
            { name: "All items" },
            { name: "Open items", filter: [{ field: "status", in: ["planned", "active"] }] },
          ],
          toolbar: true,
          filterBar: true,
          optionalColumns: ["members"],
          bulkSelection: { $bindState: "/bulk" },
          bulkSetFields: ["asset"],
        },
        slots: { bulkActions: ["openSelected"] },
        children: [],
      },
      openSelected: {
        type: "Button",
        props: { label: "Open selected", variant: "secondary" },
        on: {
          press: {
            action: "navigate",
            params: { page: "/items/selected/:items", params: { items: { $state: "/bulk" } } },
          },
        },
        children: [],
      },
      assets: {
        type: "RecordList",
        props: { recordType: "acme.example.Asset", columns: ["name"] },
        children: [],
      },
    },
  },
};

/** The items ticked in the item list, each with its status and assignee, in the order ticked. */
const selectedItemsPage: AppPageDeclaration = {
  path: "/items/selected/:items",
  frame: "app",
  params: { items: { recordType: "acme.example.Item", many: true } },
  catalog: "^0.1.49",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Selected items" },
        slots: { actions: ["back"] },
        children: ["item"],
      },
      back: {
        type: "Button",
        props: { label: "Back", variant: "secondary" },
        on: { press: { action: "navigate", params: { page: "/all-items" } } },
        children: [],
      },
      item: {
        type: "Section",
        props: {},
        repeat: { statePath: "/route/items", key: "id" },
        children: ["reference", "fields"],
      },
      reference: { type: "Text", props: { text: { $item: "title" } }, children: [] },
      fields: {
        type: "RecordDetail",
        props: {
          recordType: "acme.example.Item",
          recordId: { $item: "id" },
          fields: ["status", "assignee"],
        },
        children: [],
      },
    },
  },
};

export const itemPages = [itemPage, itemEditPage, itemListPage, selectedItemsPage];
