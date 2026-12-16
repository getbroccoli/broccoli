import { expect, it } from "vitest";

import type { FilterField } from "@getbroccoli/web-sdk/ui";

import { removedListViewSearch } from "./listViewBrowser";
import { type DeclaredListView, type ListViewRow, resolveListViewTabs } from "./personalListViews";

it("selects the first remaining tab and clears address overrides when the open edited module view is removed", () => {
  const tabs = resolvedTabs();

  const next = removedListViewSearch("open-items", "open-items", tabs);

  expect(next).toEqual({
    view: "all-items",
    sort: undefined,
    filter: undefined,
    columns: undefined,
    chips: undefined,
    group: undefined,
    folded: undefined,
  });
});

it("leaves the address alone when another view is removed", () => {
  const tabs = resolvedTabs();

  const next = removedListViewSearch("all-items", "open-items", tabs);

  expect(next).toBeNull();
});

const LIST_ID = "jobs";
const chipFields: FilterField[] = [
  {
    name: "status",
    label: "Status",
    kind: "choice",
    options: [{ id: "open", label: "Open" }],
  },
];

function resolvedTabs() {
  const declared: DeclaredListView[] = [{ name: "All items" }, { name: "Open items" }];
  const row: ListViewRow = {
    id: "view-1",
    listId: LIST_ID,
    builtIn: "open-items",
    name: "Edited open",
    hidden: false,
    chips: [],
  };
  return resolveListViewTabs(declared, [row], chipFields, false);
}
