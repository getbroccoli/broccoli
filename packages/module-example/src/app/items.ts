import type { ManualProcessDeclaration, PageDeclaration } from "@broccoli/sdk/processes";

export const itemsProcess: ManualProcessDeclaration = {
  key: "items",
  trigger: {
    kind: "manual",
    visibility: ["in_app"],
    layout: "full_screen",
    menu: { label: "Items", position: 10 },
  },
  subject: { recordType: "acme.example.Item" },
  steps: [
    {
      key: "board",
      kind: "page",
      page: "board",
      after: [{ step: "item", when: { result: "back" } }, "save"],
      results: ["open"],
      values: { itemId: "/selected/itemId" },
    },
    {
      key: "item",
      kind: "page",
      page: "item",
      after: [
        { step: "board", when: { result: "open" } },
        { step: "reassign", when: { result: "back" } },
        { step: "notes", when: { result: "back" } },
        "saveNotes",
      ],
      results: ["back", "reassign", "editNotes"],
    },
    {
      key: "reassign",
      kind: "page",
      page: "reassign",
      after: [{ step: "item", when: { result: "reassign" } }],
      results: ["save", "back"],
      values: { assignee: "/form/assignee" },
    },
    {
      key: "save",
      kind: "action",
      after: [{ step: "reassign", when: { result: "save" } }],
      action: {
        name: "acme.example.reassignItem",
        params: {
          itemId: { $step: "board.values.itemId" },
          assigneeId: { $step: "reassign.values.assignee" },
        },
      },
    },
    {
      key: "notes",
      kind: "page",
      page: "notes",
      after: [{ step: "item", when: { result: "editNotes" } }],
      results: ["save", "back"],
      values: { notes: "/notes/notes" },
    },
    {
      key: "saveNotes",
      kind: "action",
      after: [{ step: "notes", when: { result: "save" } }],
      action: {
        name: "acme.example.setItemNotes",
        params: {
          itemId: { $step: "board.values.itemId" },
          notes: { $step: "notes.values.notes" },
        },
      },
    },
  ],
};

/** Today's items, each with its asset, assignee and status; picking one opens it. */
export const boardPage: PageDeclaration = {
  id: "board",
  title: "Items today",
  catalog: "^0.1.1",
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Items today" }, children: ["items"] },
      items: {
        type: "RecordList",
        props: {
          recordType: "acme.example.Item",
          columns: ["asset", "assignee", "status"],
          filter: [{ field: "date", from: "$today", to: "$today" }],
          selection: { $bindState: "/selected/itemId" },
        },
        on: { select: { action: "result", params: { code: "open" } } },
      },
    },
  },
};

/** The item picked on the board, as the board's latest visit returned it. */
const PICKED_ITEM = {
  recordType: "acme.example.Item",
  recordId: { $state: "/steps/board/values/itemId" },
};

/** The picked item: its reference, status, details and notes, Edit notes and Reassign for those who may change it, and Back. */
export const itemPage: PageDeclaration = {
  id: "item",
  title: "Item",
  catalog: "^0.1.5",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Item" },
        children: [
          "reference",
          "status",
          "details",
          "notesSection",
          "editNotes",
          "reassign",
          "back",
        ],
      },
      reference: { type: "Field", props: { ...PICKED_ITEM, field: "reference" } },
      status: { type: "Status", props: { ...PICKED_ITEM, field: "status" } },
      details: {
        type: "RecordDetail",
        props: { ...PICKED_ITEM, fields: ["asset", "assignee", "date"] },
      },
      notesSection: { type: "Section", props: { title: "Notes" }, children: ["notes"] },
      notes: { type: "Markdown", props: { ...PICKED_ITEM, field: "notes" } },
      editNotes: {
        type: "Button",
        props: { label: "Edit notes", requires: { ...PICKED_ITEM, access: "update" } },
        on: { press: { action: "result", params: { code: "editNotes" } } },
      },
      reassign: {
        type: "Button",
        props: { label: "Reassign", requires: { ...PICKED_ITEM, access: "update" } },
        on: { press: { action: "result", params: { code: "reassign" } } },
      },
      back: {
        type: "Button",
        props: { label: "Back", variant: "secondary" },
        on: { press: { action: "result", params: { code: "back" } } },
      },
    },
  },
};

/** The picked item's assignee in a form: Save gives it to the item, Back leaves it as it was. */
export const reassignPage: PageDeclaration = {
  id: "reassign",
  title: "Reassign item",
  catalog: "^0.1.2",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Reassign item" },
        children: ["reference", "form", "save", "back"],
      },
      reference: { type: "Field", props: { ...PICKED_ITEM, field: "reference" } },
      form: {
        type: "RecordForm",
        props: { ...PICKED_ITEM, fields: ["assignee"], state: { $bindState: "/form" } },
      },
      save: {
        type: "Button",
        props: { label: "Save" },
        // The form writes this binding after an explicit pick, including None.
        visible: { $state: "/form" },
        on: { press: { action: "result", params: { code: "save" } } },
      },
      back: {
        type: "Button",
        props: { label: "Back", variant: "secondary" },
        on: { press: { action: "result", params: { code: "back" } } },
      },
    },
  },
};

/** The picked item's notes in a form: Save stores them, Back leaves them as they were. */
export const notesPage: PageDeclaration = {
  id: "notes",
  title: "Edit notes",
  catalog: "^0.1.5",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Edit notes" },
        children: ["reference", "form", "save", "back"],
      },
      reference: { type: "Field", props: { ...PICKED_ITEM, field: "reference" } },
      form: {
        type: "RecordForm",
        props: { ...PICKED_ITEM, fields: ["notes"], state: { $bindState: "/notes" } },
      },
      save: {
        type: "Button",
        props: { label: "Save" },
        // The form writes this binding after a deliberate change, including clearing the notes.
        visible: { $state: "/notes" },
        on: { press: { action: "result", params: { code: "save" } } },
      },
      back: {
        type: "Button",
        props: { label: "Back", variant: "secondary" },
        on: { press: { action: "result", params: { code: "back" } } },
      },
    },
  },
};
