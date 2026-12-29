import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { itemListPages } from "./itemListPages";
import { STARTABLE_ITEM } from "./updateItem";

/** The item page uses RecordColour, which the catalog added in 0.1.99. */
const ITEM_CATALOG = "^0.1.99";

const EDIT_CATALOG = "^0.1.7";

/** One item, found by its reference. Status shows on the detail and changes from Set status; Start shows while it is planned; Email assignee shows while the caller may update; the other fields save on change, beside an Edit button. */
const itemPage: AppPageDeclaration = {
  path: "/items/:item",
  frame: "app",
  params: { item: { recordType: "acme.example.Item", field: "reference" } },
  catalog: ITEM_CATALOG,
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
          actions: ["start", "email", "edit", "menu"],
          side: ["detail", "cost", "points", "assignee", "asset", "location", "members"],
        },
        children: ["note", "history"],
      },
      note: {
        type: "Note",
        props: { text: "The date shows in red once it has passed." },
        children: [],
      },
      menu: {
        type: "Menu",
        props: { label: "Item actions" },
        children: ["setStatus", "setColour"],
      },
      setColour: {
        type: "RecordColour",
        props: {
          recordType: "acme.example.Item",
          recordId: { $state: "/route/item/id" },
          icon: "Palette",
        },
        children: [],
      },
      setStatus: {
        type: "Menu",
        props: { label: "Set status", icon: "Cube" },
        children: ["markPlanned", "markActive", "markDone"],
      },
      markPlanned: statusButton("Planned", "planned", "Clock"),
      markActive: statusButton("Active", "active", "Play"),
      markDone: statusButton("Done", "done", "Check"),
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
      email: {
        type: "Button",
        props: {
          label: "Email assignee",
          variant: "secondary",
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
              name: "acme.example.emailAssignee",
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
          fields: ["date", "status", "assetName"],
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
      assignee: itemFieldForm("assignee"),
      asset: itemFieldForm("asset"),
      members: itemFieldForm("members"),
    },
  },
};

/** A Set status item: it sets the item's status when the viewer may update it. */
function statusButton(label: string, status: "planned" | "active" | "done", icon: string) {
  return {
    type: "Button" as const,
    props: {
      label,
      icon,
      requires: {
        recordType: "acme.example.Item",
        recordId: { $state: "/route/item/id" },
        access: "update" as const,
      },
    },
    on: {
      press: {
        action: "call" as const,
        params: {
          name: "acme.example.updateItem",
          values: { itemId: { $state: "/route/item/id" }, status },
        },
      },
    },
    children: [],
  };
}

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
function itemFieldForm(field: "points" | "assignee" | "asset" | "members") {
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
  catalog: EDIT_CATALOG,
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

export const itemPages = [itemPage, itemEditPage, ...itemListPages];
