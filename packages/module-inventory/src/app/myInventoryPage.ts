import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { ASSET_RECORD_TYPE } from "./names";
import { OVERDUE } from "./inventoryPage";
import { CATALOG } from "./pageParts";

const ASSET_PAGE = "/my-inventory/:asset";

/** What the signed-in person holds, and what their reports hold. */
export const myInventoryPage: AppPageDeclaration = {
  path: "/my-inventory",
  frame: "app",
  menu: { label: "Inventory", position: 40, icon: "package" },
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: {
          title: "Inventory",
          subtitle: "What the company gave you, and how to get help with it.",
        },
        children: ["tabs"],
      },
      tabs: { type: "Tabs", props: {}, children: ["mineTab", "teamTab", "assetsTab", "modelsTab"] },
      mineTab: { type: "Tab", props: { label: "My assets", count: true }, children: ["mine"] },
      teamTab: {
        type: "Tab",
        props: { label: "My team", count: true, hideWhenEmpty: true },
        children: ["team"],
      },
      assetsTab: catalogueTab("All assets"),
      modelsTab: catalogueTab("Models"),
      mine: assetList({
        columns: ["title", "holderSince", "returnBy", "condition"],
        filter: [{ field: "holder", isMe: true }],
        empty: "Nothing is in your name yet.",
        selected: "/selected/mine",
      }),
      team: assetList({
        columns: ["holder", "title", "holderSince", "returnBy"],
        filter: [{ field: "heldByYourReport", equals: true }],
        filterBar: true,
        views: [{ name: "All" }, { name: "Overdue", filter: OVERDUE }],
        selected: "/selected/team",
      }),
    },
  },
};

/** A tab of the catalogue page, for inventory managers. */
function catalogueTab(label: string) {
  return {
    type: "Tab",
    props: { label, page: "/inventory", requiresProfile: "MANAGER" },
    children: [],
  };
}

/** A read-only asset list whose row opens the holder's view by tag. */
function assetList(options: {
  columns: string[];
  filter: readonly Record<string, unknown>[];
  selected: string;
  empty?: string;
  filterBar?: boolean;
  views?: readonly Record<string, unknown>[];
}) {
  return {
    type: "RecordList",
    props: {
      recordType: ASSET_RECORD_TYPE,
      columns: options.columns,
      filter: options.filter,
      selection: { $bindState: options.selected },
      selectionField: "tag",
      ...(options.empty ? { empty: options.empty } : {}),
      ...(options.filterBar ? { filterBar: true } : {}),
      ...(options.views ? { views: options.views } : {}),
    },
    on: {
      select: {
        action: "navigate",
        params: {
          page: ASSET_PAGE,
          params: { asset: { $state: options.selected } },
        },
      },
    },
    children: [],
  };
}
