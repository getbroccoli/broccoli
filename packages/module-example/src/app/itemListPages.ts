import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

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
        children: ["fields"],
      },
      fields: {
        type: "RecordDetail",
        props: {
          recordType: "acme.example.Item",
          recordId: { $item: "id" },
          fields: ["reference", "status", "assignee"],
        },
        children: [],
      },
    },
  },
};

export const itemListPages = [itemListPage, selectedItemsPage];
